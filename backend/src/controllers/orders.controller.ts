import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { generateOrderNumber } from "../utils/slugify";
import { assertImages, detectImage, saveUpload, removeUpload } from "../middleware/upload";
import { buildOrderPdf } from "../utils/order-pdf";
import { notifyOrder } from "../lib/order-notification";
import { isValidOrderPdfToken, orderPdfToken } from "../lib/order-pdf-token";

const ORDER_STATUSES = [
  "PENDIENTE_VERIFICACION",
  "PAGO_VERIFICADO",
  "RECHAZADO",
  "ENVIADO",
  "ENTREGADO",
] as const;
type OrderStatusValue = (typeof ORDER_STATUSES)[number];

// Tope de unidades por línea: coincide con CART_MAX_QTY del frontend. Frena
// pedidos absurdos o abuso directo de la API con qty gigante.
const MAX_QTY_PER_ITEM = 99;
// Nadie llega a 100 productos distintos en un pedido; acota el payload.
const MAX_DISTINCT_ITEMS = 100;

const orderItemSchema = z.object({
  productId: z.string().min(1),
  qty: z.coerce.number().int().positive().max(MAX_QTY_PER_ITEM),
});

const orderInputSchema = z.object({
  customerName: z.string().trim().min(2, "El nombre es obligatorio.").max(120),
  customerPhone: z
    .string()
    .trim()
    .max(20, "Ingresa un celular válido.")
    .regex(/^\+?[\d\s()-]+$/, "Ingresa un celular válido.")
    .refine((v) => v.replace(/\D/g, "").length >= 6, "Ingresa un celular válido."),
  address: z.string().trim().min(5, "La dirección es obligatoria.").max(200),
  district: z.string().trim().max(120).optional(),
  paymentMethod: z.enum(["YAPE", "PLIN"]),
  items: z.string().min(1), // JSON string (multipart no soporta arrays anidados directo)
  // Total que el cliente vio en pantalla (y pagó). Si ya no coincide, se avisa.
  expectedTotal: z.coerce.number().nonnegative().optional(),
});

export async function createOrder(req: Request, res: Response) {
  const parsed = orderInputSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }

  let items: { productId: string; qty: number }[];
  try {
    items = z
      .array(orderItemSchema)
      .min(1)
      .max(MAX_DISTINCT_ITEMS)
      .parse(JSON.parse(parsed.data.items));
  } catch {
    throw new HttpError(400, "El carrito enviado es inválido.");
  }

  const file = req.file as Express.Multer.File | undefined;
  if (!file) {
    throw new HttpError(400, "Sube la captura del comprobante de pago.");
  }
  assertImages([file]);

  const productIds = items.map((i) => i.productId);
  const products = await prisma.product.findMany({ where: { id: { in: productIds } } });
  if (products.length !== productIds.length) {
    throw new HttpError(400, "Uno o más productos del carrito ya no existen.");
  }

  const soldOut = products.find((p) => p.stock === "AGOTADO");
  if (soldOut) {
    throw new HttpError(409, `«${soldOut.name}» está agotado. Quítalo del carrito para continuar.`);
  }

  const orderItemsData = items.map((item) => {
    const product = products.find((p) => p.id === item.productId)!;
    return {
      product: { connect: { id: product.id } },
      name: product.name,
      sku: product.sku,
      price: product.price,
      qty: item.qty,
    };
  });

  const total = orderItemsData.reduce(
    (sum, item) => sum.plus(item.price.times(item.qty)),
    new Prisma.Decimal(0),
  );

  const { expectedTotal } = parsed.data;
  if (expectedTotal !== undefined && Math.abs(total.toNumber() - expectedTotal) > 0.005) {
    throw new HttpError(
      409,
      `Los precios cambiaron mientras comprabas. El total actual es S/ ${total.toFixed(2)}. Revisa tu pedido; si ya pagaste, escríbenos por WhatsApp.`,
    );
  }

  const receiptUrl = await saveUpload(file, "receipts");

  const insert = () =>
    prisma.order.create({
      data: {
        orderNumber: generateOrderNumber(),
        customerName: parsed.data.customerName,
        customerPhone: parsed.data.customerPhone,
        address: parsed.data.address,
        district: parsed.data.district || null,
        paymentMethod: parsed.data.paymentMethod,
        receiptUrl,
        total,
        items: { create: orderItemsData },
      },
    });

  let order: Awaited<ReturnType<typeof insert>> | undefined;
  try {
    for (let attempt = 1; !order; attempt++) {
      try {
        order = await insert();
      } catch (e) {
        const duplicated = e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
        if (!duplicated || attempt >= 5) throw e;
      }
    }
  } catch (e) {
    await removeUpload(receiptUrl); // no dejar la captura huérfana
    throw e;
  }

  // La respuesta es pública: solo lo que el cliente necesita.
  res.status(201).json({
    id: order.id,
    orderNumber: order.orderNumber,
    total: order.total,
    status: order.status,
    receiptPdfPath: `/api/orders/public/${order.id}/pdf?t=${orderPdfToken(order.id)}`,
  });

  // En segundo plano: el cliente no espera al correo y un fallo no afecta su pedido.
  void notifyOrder(order.id, {
    automatic: true,
    receipt: {
      filename: `captura-pago-${order.orderNumber}${detectImage(file.buffer)!.ext}`,
      content: file.buffer,
    },
  });
}

async function sendOrderPdf(orderId: string, res: Response) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });
  if (!order) throw new HttpError(404, "Pedido no encontrado.");

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="boleta-${order.orderNumber}.pdf"`
  );

  const doc = buildOrderPdf(order);
  doc.pipe(res);
  doc.end();
}

/** Público: el cliente descarga SU boleta con el enlace firmado. */
export async function getPublicOrderPdf(req: Request, res: Response) {
  if (!isValidOrderPdfToken(req.params.id, req.query.t)) {
    throw new HttpError(404, "Enlace no válido.");
  }
  await sendOrderPdf(req.params.id, res);
}

// ---------- Admin ----------

export async function listOrders(req: Request, res: Response) {
  const { status } = req.query as { status?: string };
  if (status && !ORDER_STATUSES.includes(status as OrderStatusValue)) {
    throw new HttpError(400, "Estado de pedido inválido.");
  }
  const orders = await prisma.order.findMany({
    where: status ? { status: status as OrderStatusValue } : undefined,
    include: { items: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(orders);
}

export async function getOrder(req: Request, res: Response) {
  const order = await prisma.order.findUnique({
    where: { id: req.params.id },
    include: { items: true },
  });
  if (!order) throw new HttpError(404, "Pedido no encontrado.");
  res.json(order);
}

export async function getOrderReceiptPdf(req: Request, res: Response) {
  await sendOrderPdf(req.params.id, res);
}

/** Reenvía el correo de aviso de un pedido. */
export async function resendOrderNotification(req: Request, res: Response) {
  const result = await notifyOrder(req.params.id, { automatic: false });
  if (!result.ok) throw new HttpError(400, result.error);
  res.json({ ok: true });
}

const statusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
});

export async function updateOrderStatus(req: Request, res: Response) {
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Estado inválido.");

  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) throw new HttpError(404, "Pedido no encontrado.");

  const updated = await prisma.order.update({
    where: { id: req.params.id },
    data: { status: parsed.data.status },
  });
  res.json(updated);
}

export async function deleteOrder(req: Request, res: Response) {
  const order = await prisma.order.findUnique({ where: { id: req.params.id } });
  if (!order) throw new HttpError(404, "Pedido no encontrado.");

  // Los ítems se borran en cascada (onDelete: Cascade en la relación).
  await prisma.order.delete({ where: { id: order.id } });

  // Limpia la captura del comprobante; si falla, el pedido ya se borró.
  await removeUpload(order.receiptUrl).catch(() => {});
  res.status(204).send();
}
