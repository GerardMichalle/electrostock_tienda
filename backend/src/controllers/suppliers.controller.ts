// Proveedores (ADMIN y PERSONAL; eliminar, solo ADMIN).
import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

const supplierSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del proveedor.").max(120),
  contactName: optionalText(120),
  phone: optionalText(40),
  email: z
    .string()
    .trim()
    .max(160)
    .optional()
    .transform((v) => v || null)
    .refine((v) => v === null || z.string().email().safeParse(v).success, "Correo inválido."),
  notes: optionalText(1000),
});

function parse(body: unknown) {
  const parsed = supplierSchema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  return parsed.data;
}

const notFound = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025";

export async function listSuppliers(_req: Request, res: Response) {
  const suppliers = await prisma.supplier.findMany({
    include: { _count: { select: { products: true } } },
    orderBy: { name: "asc" },
  });
  res.json(suppliers);
}

export async function createSupplier(req: Request, res: Response) {
  res.status(201).json(await prisma.supplier.create({ data: parse(req.body) }));
}

export async function updateSupplier(req: Request, res: Response) {
  try {
    res.json(await prisma.supplier.update({ where: { id: req.params.id }, data: parse(req.body) }));
  } catch (e) {
    if (notFound(e)) throw new HttpError(404, "Proveedor no encontrado.");
    throw e;
  }
}

/** Los productos del proveedor quedan "sin proveedor" (onDelete: SetNull). */
export async function deleteSupplier(req: Request, res: Response) {
  try {
    await prisma.supplier.delete({ where: { id: req.params.id } });
  } catch (e) {
    if (notFound(e)) throw new HttpError(404, "Proveedor no encontrado.");
    throw e;
  }
  res.status(204).send();
}
