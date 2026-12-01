// Inventario del panel (ADMIN y PERSONAL). El costo solo lo ve el ADMIN.
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { moveStock } from "../lib/inventory";

const SETTINGS_ID = "main";

/** Lista liviana de todos los productos con sus datos de stock (sin fichas ni galerías). */
export async function listInventory(req: Request, res: Response) {
  const [items, settings] = await Promise.all([
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        sku: true,
        slug: true,
        price: true,
        compareAtPrice: true,
        offerEndsAt: true,
        costPrice: req.user!.role === "ADMIN",
        stock: true,
        stockQty: true,
        minStock: true,
        supplierId: true,
        supplier: { select: { name: true } },
        category: { select: { name: true, slug: true } },
        subcategory: { select: { slug: true } },
        images: { select: { url: true }, orderBy: { order: "asc" }, take: 1 },
        createdAt: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.storeSettings.findUnique({
      where: { id: SETTINGS_ID },
      select: { defaultMinStock: true },
    }),
  ]);
  res.json({ defaultMinStock: settings?.defaultMinStock ?? 5, items });
}

const movementSchema = z.discriminatedUnion("type", [
  // Compra o reposición: suma unidades
  z.object({
    type: z.literal("ENTRADA"),
    quantity: z.number().int().min(1, "La cantidad debe ser al menos 1.").max(1_000_000),
    note: z.string().trim().max(200).optional(),
  }),
  // Conteo físico: la cantidad es la que hay ahora (el sistema calcula la diferencia)
  z.object({
    type: z.literal("AJUSTE"),
    quantity: z.number().int().min(0, "La cantidad no puede ser negativa.").max(1_000_000),
    note: z.string().trim().max(200).optional(),
  }),
]);

export async function createMovement(req: Request, res: Response) {
  const parsed = movementSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const { type, quantity, note } = parsed.data;
  const productId = req.params.id;

  const stockAfter = await prisma.$transaction(async (tx) => {
    // Bloquea la fila: una venta simultánea no puede desfasar el conteo
    await tx.$queryRaw`SELECT 1 FROM "productos" WHERE "id" = ${productId} FOR UPDATE`;
    const product = await tx.product.findUnique({
      where: { id: productId },
      select: { stockQty: true },
    });
    if (!product) throw new HttpError(404, "Producto no encontrado.");
    // Un producto sin control de cantidad empieza en 0
    if (product.stockQty === null) {
      await tx.product.update({ where: { id: productId }, data: { stockQty: 0 } });
    }
    const current = product.stockQty ?? 0;
    const delta = type === "ENTRADA" ? quantity : quantity - current;
    if (delta === 0 && product.stockQty !== null) return current;
    return moveStock(tx, productId, delta, type, {
      note: note || (product.stockQty === null ? "Inicio del control de stock" : null),
      userName: req.user!.name,
    });
  });
  res.status(201).json({ stockAfter });
}

export async function listMovements(req: Request, res: Response) {
  const productId = typeof req.query.productId === "string" ? req.query.productId : undefined;
  const limit = Math.min(Math.max(Number(req.query.limit) || 300, 1), 2000);
  const movements = await prisma.inventoryMovement.findMany({
    where: productId ? { productId } : undefined,
    include: { product: { select: { name: true, sku: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
  res.json(movements);
}
