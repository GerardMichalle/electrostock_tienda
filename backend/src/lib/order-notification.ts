// Aviso por correo de un pedido: arma el correo, adjunta la boleta (y la
// captura del pago si la tenemos) y deja registrado en el pedido si salió.
import { prisma } from "./prisma";
import { sendMail, type Attachment, type SendResult } from "./mailer";
import { emailSchema } from "./password";
import { buildOrderEmail } from "../utils/order-email";
import { brandImages } from "../utils/email-layout";
import { orderPdfBuffer } from "../utils/order-pdf";
import { isLowStock } from "./inventory";

export const MAX_RECIPIENTS = 5;

/** "a@x.com, b@y.com" → lista sin repetidos. */
export function splitEmails(value: string | null | undefined): string[] {
  return [...new Set((value ?? "").split(/[,;\s]+/).filter(Boolean).map((e) => e.toLowerCase()))];
}

/** Destinatarios: lo configurado en el panel; si no, ORDER_NOTIFY_EMAIL. */
export function resolveRecipients(configured: string | null | undefined): string[] {
  const list = splitEmails(configured);
  return (list.length ? list : splitEmails(process.env.ORDER_NOTIFY_EMAIL))
    .filter((email) => emailSchema.safeParse(email).success)
    .slice(0, MAX_RECIPIENTS);
}

/** URL pública del frontend, para el botón "Ver el pedido en el panel". */
export function panelUrl(): string {
  const origins = (process.env.CORS_ORIGIN ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const url =
    process.env.ADMIN_PANEL_URL?.trim() ||
    origins.find((o) => !o.includes("localhost")) ||
    origins[0] ||
    "http://localhost:3000";
  return url.replace(/\/$/, "");
}

/** Productos del pedido que quedaron en su stock mínimo o por debajo. */
async function lowStockOf(
  order: { items: { productId: string | null }[] },
  settings: { defaultMinStock: number } | null,
) {
  const ids = order.items.map((i) => i.productId).filter((id): id is string => Boolean(id));
  const products = await prisma.product.findMany({
    where: { id: { in: ids }, stockQty: { not: null } },
    select: { name: true, sku: true, stockQty: true, minStock: true },
  });
  const defaultMin = settings?.defaultMinStock ?? 5;
  return products
    .filter((p) => isLowStock(p.stockQty, p.minStock, defaultMin))
    .map((p) => ({ ...p, stockQty: p.stockQty ?? 0, minStock: p.minStock ?? defaultMin }));
}

/**
 * Nunca lanza. Con `automatic` respeta el interruptor del panel y usa una clave
 * de idempotencia; el reenvío manual siempre envía.
 */
export async function notifyOrder(
  orderId: string,
  options: { automatic: boolean; receipt?: Attachment },
): Promise<SendResult> {
  try {
    const [found, settings] = await Promise.all([
      prisma.order.findUnique({
        where: { id: orderId },
        include: { items: { include: { product: { select: { sku: true } } } } },
      }),
      prisma.storeSettings.findUnique({ where: { id: "main" } }),
    ]);
    if (!found) return { ok: false, error: "Pedido no encontrado." };
    // Pedidos antiguos no guardaron el SKU: se toma el actual del producto
    const order = {
      ...found,
      items: found.items.map(({ product, ...item }) => ({
        ...item,
        sku: item.sku ?? product?.sku ?? null,
      })),
    };
    if (options.automatic && settings?.notifyEnabled === false) {
      return { ok: false, error: "Los avisos están desactivados." };
    }

    const to = resolveRecipients(settings?.notifyEmails);
    let result: SendResult;
    if (!to.length) {
      result = { ok: false, error: "No hay un correo de destino configurado (sección Alertas)." };
    } else {
      const mail = buildOrderEmail(order, {
        recipientName: settings?.notifyName,
        panelUrl: panelUrl(),
        receiptUrl: order.receiptUrl.startsWith("http") ? order.receiptUrl : null,
        lowStock: settings?.stockAlertsEnabled === false ? [] : await lowStockOf(order, settings),
      });
      const attachments: Attachment[] = [
        { filename: `boleta-${order.orderNumber}.pdf`, content: await orderPdfBuffer(order) },
      ];
      if (options.receipt) attachments.push(options.receipt);
      attachments.push(...brandImages()); // logo y adornos incrustados en el HTML
      result = await sendMail({
        to,
        ...mail,
        attachments,
        idempotencyKey: options.automatic ? `pedido-${order.id}` : undefined,
      });
    }

    await prisma.order.update({
      where: { id: order.id },
      data: result.ok
        ? { notifiedAt: new Date(), notifyError: null }
        : { notifyError: result.error },
    });
    if (!result.ok) {
      // eslint-disable-next-line no-console
      console.warn(`[aviso] Pedido ${order.orderNumber}: ${result.error}`);
    }
    return result;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.error("[aviso] Error inesperado al avisar un pedido:", e);
    return { ok: false, error: "No se pudo preparar el aviso." };
  }
}
