// Correo "tienes un pedido pendiente" para el dueño de la tienda.
// HTML con tablas y estilos en línea (Gmail ignora casi todo lo demás).
import type { Order, OrderItem } from "@prisma/client";
import { formatDate, money, PAYMENT_LABEL } from "./order-pdf";

type OrderWithItems = Order & { items: OrderItem[] };

const BRAND = "#1554b3";

/** TODO texto que escribe una persona pasa por aquí antes de entrar al HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Celular → enlace de WhatsApp. Sin código de país se asume Perú. */
function whatsappUrl(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (!phone.trim().startsWith("+") && digits.length === 9) digits = `51${digits}`;
  return `https://wa.me/${digits}`;
}

export function buildOrderEmail(
  order: OrderWithItems,
  options: { recipientName?: string | null; panelUrl: string; receiptUrl?: string | null },
): { subject: string; html: string; text: string } {
  const greeting = options.recipientName?.trim()
    ? `Hola ${options.recipientName.trim()},`
    : "Hola,";
  const date = formatDate(order.createdAt);
  const method = PAYMENT_LABEL[order.paymentMethod] ?? order.paymentMethod;
  const panelLink = `${options.panelUrl}/admin/pedidos?pedido=${encodeURIComponent(order.orderNumber)}`;
  const units = order.items.reduce((sum, i) => sum + i.qty, 0);
  const whatsapp = whatsappUrl(order.customerPhone);
  const warning = `Antes de marcarlo como pagado, confirma en tu app de ${method} que el dinero llegó. Una captura sola no prueba el pago.`;

  const rows: [string, string][] = [
    ["N.° de pedido", order.orderNumber],
    ["Fecha", date],
    ["Cliente", order.customerName],
    ["Celular", order.customerPhone],
    ["Dirección", order.address],
    ["Distrito", order.district || "—"],
    ["Pago por", method],
  ];

  const cell = "padding:8px 10px;border-bottom:1px solid #e2e8f0;vertical-align:top;";
  const dataTable = rows
    .map(
      ([label, value]) =>
        `<tr><td style="${cell}color:#64748b;font-size:13px;width:34%;">${label}</td>` +
        `<td style="${cell}color:#0f172a;font-size:14px;font-weight:700;word-break:break-word;">${escapeHtml(value)}</td></tr>`,
    )
    .join("");

  const productRows = order.items
    .map(
      (i) =>
        `<tr><td style="${cell}font-size:13px;color:#0f172a;">${escapeHtml(i.name)}` +
        (i.sku ? `<br><span style="color:#64748b;font-size:11px;">SKU ${escapeHtml(i.sku)}</span>` : "") +
        `</td><td align="center" style="${cell}font-size:14px;font-weight:700;">${i.qty}</td>` +
        `<td align="right" style="${cell}font-size:13px;white-space:nowrap;">${money(i.price)}</td>` +
        `<td align="right" style="${cell}font-size:13px;white-space:nowrap;font-weight:700;">${money(Number(i.price) * i.qty)}</td></tr>`,
    )
    .join("");

  const button = (href: string, label: string, color: string) =>
    `<a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;margin:0 8px 8px 0;background:${color};color:#ffffff;padding:12px 20px;font-size:14px;font-weight:700;text-decoration:none;border-radius:8px;">${label}</a>`;

  const th = "padding:8px 10px;background:#f1f5f9;color:#475569;font-size:11px;text-transform:uppercase;";

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 10px;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;">
<tr><td style="background:${BRAND};padding:22px 24px;color:#ffffff;">
<div style="font-size:13px;letter-spacing:.12em;font-weight:700;">AMYTRONICS</div>
<div style="font-size:22px;font-weight:800;margin-top:6px;">Pedido pendiente de verificar</div></td></tr>
<tr><td style="padding:22px 24px;">
<p style="margin:0 0 6px;font-size:18px;font-weight:800;color:#0f172a;">${escapeHtml(greeting)}</p>
<p style="margin:0 0 18px;font-size:14px;color:#475569;line-height:1.6;">Tienes un pedido nuevo pendiente: <b>${units} ${units === 1 ? "unidad" : "unidades"}</b> por <b>${money(order.total)}</b>.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">${dataTable}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:20px;">
<tr><th align="left" style="${th}">Producto</th><th style="${th}">Cant.</th><th align="right" style="${th}">P. unit.</th><th align="right" style="${th}">Subtotal</th></tr>
${productRows}
<tr><td colspan="3" align="right" style="padding:12px 10px;font-size:15px;font-weight:800;">TOTAL</td>
<td align="right" style="padding:12px 10px;font-size:17px;font-weight:800;color:${BRAND};white-space:nowrap;">${money(order.total)}</td></tr>
</table>
<div>${button(panelLink, "Ver el pedido en el panel", BRAND)}${whatsapp ? button(whatsapp, "Escribir al cliente", "#15803d") : ""}</div>
${options.receiptUrl ? `<p style="margin:8px 0 0;font-size:13px;"><a href="${escapeHtml(options.receiptUrl)}" target="_blank" style="color:${BRAND};">Ver la captura del pago</a></p>` : ""}
<p style="margin:16px 0 0;padding:12px 14px;background:#fffbeb;border-radius:8px;color:#92400e;font-size:12.5px;line-height:1.55;">${escapeHtml(warning)}</p>
</td></tr></table>
</td></tr></table></body></html>`;

  const text = [
    greeting,
    "",
    "Tienes un pedido nuevo pendiente de verificar.",
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    "Productos:",
    ...order.items.map(
      (i) =>
        `- ${i.qty} x ${i.name}${i.sku ? ` (SKU ${i.sku})` : ""}: ${money(Number(i.price) * i.qty)}`,
    ),
    "",
    `TOTAL: ${money(order.total)}`,
    "",
    `Ver en el panel: ${panelLink}`,
    ...(options.receiptUrl ? [`Captura del pago: ${options.receiptUrl}`] : []),
    "",
    warning,
  ].join("\n");

  return {
    subject: `Pedido pendiente ${order.orderNumber} · ${money(order.total)}`,
    html,
    text,
  };
}
