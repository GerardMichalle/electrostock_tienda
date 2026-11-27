import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { signToken } from "../middleware/auth";
import { DUMMY_HASH, emailSchema, hashPassword, newPasswordSchema } from "../lib/password";

type PublicUser = { id: string; email: string; name: string; role: string };

const publicUser = ({ id, email, name, role }: PublicUser) => ({ id, email, name, role });

/** Busca sin distinguir mayúsculas (cuentas antiguas pueden tenerlas). */
export const findByEmail = (email: string) =>
  prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "La contraseña es obligatoria.").max(200),
});

export async function login(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const { email, password } = parsed.data;

  const user = await findByEmail(email);
  // Se compara siempre, exista o no el correo (misma demora en ambos casos).
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.active) {
    throw new HttpError(401, "Correo o contraseña incorrectos.");
  }

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  res.json({ token: signToken(user), user: publicUser(user) });
}

export async function me(req: Request, res: Response) {
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user) throw new HttpError(404, "Usuario no encontrado.");
  res.json(publicUser(user));
}

const profileSchema = z.object({
  name: z.string().trim().min(2, "Escribe tu nombre.").max(80),
  email: emailSchema,
  currentPassword: z.string().max(200).optional(),
});

/** Mi cuenta: nombre y correo. Cambiar el correo exige la contraseña actual. */
export async function updateProfile(req: Request, res: Response) {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const { name, email, currentPassword } = parsed.data;

  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user) throw new HttpError(404, "Usuario no encontrado.");

  if (email !== user.email.toLowerCase()) {
    // 400 y no 401: un 401 le indica al panel que la sesión venció.
    if (!currentPassword || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new HttpError(400, "Para cambiar el correo escribe tu contraseña actual correcta.");
    }
    const taken = await findByEmail(email);
    if (taken && taken.id !== user.id) {
      throw new HttpError(409, "Ya existe un usuario con ese correo.");
    }
  }

  const updated = await prisma.user.update({ where: { id: user.id }, data: { name, email } });
  res.json(publicUser(updated));
}

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Ingresa tu contraseña actual.").max(200),
  newPassword: newPasswordSchema,
});

export async function changePassword(req: Request, res: Response) {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const { currentPassword, newPassword } = parsed.data;

  const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
  if (!user) throw new HttpError(404, "Usuario no encontrado.");

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) throw new HttpError(400, "La contraseña actual no es correcta.");

  if (currentPassword === newPassword) {
    throw new HttpError(400, "La nueva contraseña debe ser distinta de la actual.");
  }

  // Subir tokenVersion cierra las demás sesiones; esta recibe un token nuevo.
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(newPassword), tokenVersion: { increment: 1 } },
  });

  res.json({ ok: true, token: signToken(updated) });
}
