// Gestión del equipo (solo rol ADMIN).
import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { emailSchema, hashPassword, newPasswordSchema } from "../lib/password";
import { findByEmail } from "./auth.controller";

// Nunca se devuelve passwordHash.
const SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  active: true,
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const nameSchema = z.string().trim().min(2, "Escribe el nombre.").max(80);
const roleSchema = z.enum(["ADMIN", "STAFF"], {
  errorMap: () => ({ message: "Rol inválido." }),
});

const createSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: newPasswordSchema,
  role: roleSchema.default("STAFF"),
});

const updateSchema = z.object({
  name: nameSchema.optional(),
  email: emailSchema.optional(),
  role: roleSchema.optional(),
  active: z.boolean().optional(),
  password: newPasswordSchema.optional(),
});

function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  return parsed.data;
}

/** La tienda nunca puede quedarse sin un administrador activo. */
async function assertAnotherAdmin(tx: Prisma.TransactionClient, excludedId: string) {
  const others = await tx.user.count({
    where: { role: "ADMIN", active: true, id: { not: excludedId } },
  });
  if (others === 0) {
    throw new HttpError(409, "Debe quedar al menos un administrador activo.");
  }
}

// Serializable: dos admins no pueden quitarse el rol mutuamente a la vez.
const SERIALIZABLE = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

export async function listUsers(_req: Request, res: Response) {
  res.json(await prisma.user.findMany({ select: SELECT, orderBy: { createdAt: "asc" } }));
}

export async function createUser(req: Request, res: Response) {
  const { name, email, password, role } = parse(createSchema, req.body);
  if (await findByEmail(email)) {
    throw new HttpError(409, "Ya existe un usuario con ese correo.");
  }
  const user = await prisma.user.create({
    data: { name, email, role, passwordHash: await hashPassword(password) },
    select: SELECT,
  });
  res.status(201).json(user);
}

export async function updateUser(req: Request, res: Response) {
  const { id } = req.params;
  const data = parse(updateSchema, req.body);
  const isSelf = id === req.user!.userId;

  if (isSelf && (data.role !== undefined || data.active !== undefined || data.password)) {
    throw new HttpError(
      400,
      "No puedes cambiar tu propio rol, estado o contraseña aquí. Tu contraseña se cambia en «Mi cuenta».",
    );
  }
  if (data.email) {
    const taken = await findByEmail(data.email);
    if (taken && taken.id !== id) {
      throw new HttpError(409, "Ya existe un usuario con ese correo.");
    }
  }
  const passwordHash = data.password ? await hashPassword(data.password) : undefined;

  const user = await prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({ where: { id } });
    if (!current) throw new HttpError(404, "Usuario no encontrado.");

    const losesAdmin =
      current.role === "ADMIN" &&
      current.active &&
      (data.role === "STAFF" || data.active === false);
    if (losesAdmin) await assertAnotherAdmin(tx, id);

    const closeSessions =
      Boolean(passwordHash) ||
      (data.role !== undefined && data.role !== current.role) ||
      data.active === false;

    return tx.user.update({
      where: { id },
      data: {
        name: data.name,
        email: data.email,
        role: data.role,
        active: data.active,
        passwordHash,
        ...(closeSessions ? { tokenVersion: { increment: 1 } } : {}),
      },
      select: SELECT,
    });
  }, SERIALIZABLE);

  res.json(user);
}

export async function deleteUser(req: Request, res: Response) {
  const { id } = req.params;
  if (id === req.user!.userId) {
    throw new HttpError(400, "No puedes eliminar tu propia cuenta.");
  }
  await prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({ where: { id } });
    if (!current) throw new HttpError(404, "Usuario no encontrado.");
    if (current.role === "ADMIN" && current.active) await assertAnotherAdmin(tx, id);
    await tx.user.delete({ where: { id } });
  }, SERIALIZABLE);
  res.status(204).send();
}
