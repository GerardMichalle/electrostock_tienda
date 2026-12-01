// Stock por cantidad. Todo cambio de unidades pasa por `moveStock`, que deja el
// movimiento en el historial. Los productos sin cantidad (stockQty null) no se
// tocan: siguen funcionando solo con el estado En stock / Agotado.
import { Prisma, type MovementType, type StockStatus } from "@prisma/client";
import { HttpError } from "./errors";

type Tx = Prisma.TransactionClient;

export type MovementRef = {
  orderId?: string;
  orderNumber?: string;
  userName?: string | null;
  note?: string | null;
};

/** En 0 el producto se agota; al reponer desde 0 vuelve a estar en stock. */
export function stockStatusFor(
  prevQty: number | null,
  nextQty: number | null,
  status: StockStatus,
): StockStatus {
  if (nextQty === null) return status;
  if (nextQty <= 0) return "AGOTADO";
  if ((prevQty ?? 0) <= 0 && status === "AGOTADO") return "EN_STOCK";
  return status;
}

export const isLowStock = (qty: number | null, min: number | null, defaultMin: number) =>
  qty !== null && qty <= (min ?? defaultMin);

/**
 * Suma `delta` (negativo = salida) a un producto con control de cantidad y
 * registra el movimiento. Con `requireAvailable` no deja bajar de 0: la
 * condición va en el mismo UPDATE, así dos compras simultáneas no venden la
 * misma unidad. Devuelve el stock final, o null si el producto no lleva cantidad.
 */
export async function moveStock(
  tx: Tx,
  productId: string,
  delta: number,
  type: MovementType,
  ref: MovementRef = {},
  requireAvailable = false,
): Promise<number | null> {
  const before = await tx.product.findUnique({
    where: { id: productId },
    select: { stockQty: true, name: true },
  });
  if (!before || before.stockQty === null) return null;

  let after: { stockQty: number | null; stock: StockStatus };
  try {
    after = await tx.product.update({
      where: {
        id: productId,
        stockQty: requireAvailable && delta < 0 ? { gte: -delta } : { not: null },
      },
      data: { stockQty: { increment: delta } },
      select: { stockQty: true, stock: true },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") {
      throw new HttpError(
        409,
        before.stockQty > 0
          ? `Solo quedan ${before.stockQty} unidades de «${before.name}». Ajusta la cantidad.`
          : `«${before.name}» está agotado. Quítalo del carrito para continuar.`,
      );
    }
    throw e;
  }

  const stockAfter = after.stockQty ?? 0;
  const status = stockStatusFor(stockAfter - delta, stockAfter, after.stock);
  if (status !== after.stock) {
    await tx.product.update({ where: { id: productId }, data: { stock: status } });
  }
  await tx.inventoryMovement.create({
    data: {
      productId,
      type,
      quantity: delta,
      stockAfter,
      note: ref.note ?? null,
      orderId: ref.orderId ?? null,
      orderNumber: ref.orderNumber ?? null,
      userName: ref.userName ?? null,
    },
  });
  return stockAfter;
}

/** Descuenta las unidades de un pedido (falla con 409 si alguna no alcanza). */
export async function deductOrderStock(
  tx: Tx,
  items: { productId: string | null; qty: number }[],
  ref: MovementRef,
) {
  for (const item of items) {
    if (item.productId) await moveStock(tx, item.productId, -item.qty, "VENTA", ref, true);
  }
}

/**
 * Devuelve al stock lo que el pedido descontó. Se calcula con sus movimientos,
 * no con sus ítems: si el producto empezó a llevar cantidad después del
 * pedido, no se suman unidades que nunca salieron.
 */
export async function restoreOrderStock(tx: Tx, ref: MovementRef & { orderId: string }) {
  const net = await tx.inventoryMovement.groupBy({
    by: ["productId"],
    where: { orderId: ref.orderId },
    _sum: { quantity: true },
  });
  for (const row of net) {
    const taken = -(row._sum.quantity ?? 0);
    if (taken > 0) await moveStock(tx, row.productId, taken, "DEVOLUCION", ref);
  }
}
