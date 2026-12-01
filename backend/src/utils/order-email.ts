// Correo del pedido para el dueño de la tienda. El marco de marca está en
// email-layout.ts; aquí va el contenido. El SKU es el protagonista de cada
// producto: es el código con el que se busca para preparar el pedido.
import type { Order, OrderItem } from "@prisma/client";
import { BRAND_BLUE, BRAND_NAVY, emailFrame, escapeHtml } from "./email-layout";
import { formatDate, money, PAYMENT_LABEL, STATUS_LABEL } from "./order-pdf";

type OrderWithItems = Order & { items: OrderItem[] };

/** Celular → enlace de WhatsApp. Sin código de país se asume Perú. */
function whatsappUrl(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (!phone.trim().startsWith("+") && digits.length === 9) digits = `51${digits}`;
  return `https://wa.me/${digits}`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type LowStockItem = { name: string; sku: string; stockQty: number; minStock: number };

const lowStockLabel = (p: LowStockItem) =>
  p.stockQty === 0 ? "AGOTADO" : `quedan ${p.stockQty} (mínimo ${p.minStock})`;

function lowStockBlock(items: LowStockItem[]): string {
  if (!items.length) return "";
  const rows = items
    .map(
      (p) =>
        `<tr><td style="padding:6px 0;font-size:13px;color:#7c2d12;"><b style="font-family:'Courier New',Consolas,monospace;">${escapeHtml(p.sku)}</b> · ${escapeHtml(p.name)}</td>` +
        `<td align="right" style="padding:6px 0 6px 10px;font-size:13px;font-weight:800;color:#b91c1c;white-space:nowrap;">${lowStockLabel(p)}</td></tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;background:#fff1f2;border:1px solid #fecdd3;border-radius:14px;">
<tr><td style="padding:14px 16px;">
<div style="font-size:12px;font-weight:800;letter-spacing:.12em;color:#b91c1c;">STOCK BAJO · TOCA REPONER</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px;">${rows}</table>
</td></tr></table>`;
}

const sectionTitle = (text: string) =>
  `<div style="margin:24px 0 10px;font-size:12px;font-weight:800;letter-spacing:.12em;color:${BRAND_NAVY};text-transform:uppercase;">${text}</div>`;

function productCard(item: OrderItem): string {
  const code = item.sku
    ? `<span style="display:inline-block;background:${BRAND_NAVY};color:#ffffff;border-radius:8px;padding:6px 11px;font-family:'Courier New',Consolas,monospace;font-size:17px;font-weight:700;letter-spacing:1px;word-break:break-all;">${escapeHtml(item.sku)}</span>`
    : `<span style="display:inline-block;background:#e2e8f0;color:#475569;border-radius:8px;padding:6px 11px;font-size:12px;font-weight:700;">Sin SKU</span>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:10px;border:1px solid #dbe4f0;border-radius:14px;">
<tr><td valign="middle" style="padding:12px 14px 0;">
<div style="font-size:10px;font-weight:800;letter-spacing:.14em;color:#64748b;margin-bottom:4px;">SKU</div>${code}</td>
<td valign="middle" align="right" width="90" style="padding:12px 14px 0 0;">
<div style="font-size:10px;font-weight:800;letter-spacing:.14em;color:#64748b;margin-bottom:4px;">CANT.</div>
<span style="display:inline-block;background:#e8f0fd;color:${BRAND_BLUE};border-radius:8px;padding:5px 12px;font-size:18px;font-weight:800;white-space:nowrap;">&times;&nbsp;${item.qty}</span></td></tr>
<tr><td colspan="2" style="padding:10px 14px 0;font-size:15px;font-weight:700;color:#0f172a;line-height:1.35;word-break:break-word;">${escapeHtml(item.name)}</td></tr>
<tr><td style="padding:6px 14px 12px;font-size:12.5px;color:#64748b;">${money(item.price)} c/u</td>
<td align="right" style="padding:6px 14px 12px 0;font-size:15px;font-weight:800;color:#0f172a;white-space:nowrap;">${money(Number(item.price) * item.qty)}</td></tr>
</table>`;
}

export function buildOrderEmail(
  order: OrderWithItems,
  options: {
    recipientName?: string | null;
    panelUrl: string;
    receiptUrl?: string | null;
    /** productos del pedido que quedaron en su stock mínimo o menos */
    lowStock?: LowStockItem[];
  },
): { subject: string; html: string; text: string } {
  const greeting = options.recipientName?.trim()
    ? `Hola ${options.recipientName.trim()},`
    : "Hola,";
  // "p. m." no debe partirse en dos líneas en el celular
  const date = formatDate(order.createdAt).replace(/([ap])\.\s+m\./, "$1. m.");
  const method = PAYMENT_LABEL[order.paymentMethod] ?? order.paymentMethod;
  const panelLink = `${options.panelUrl}/admin/pedidos?pedido=${encodeURIComponent(order.orderNumber)}`;
  const units = order.items.reduce((sum, i) => sum + i.qty, 0);
  const summary = `${plural(units, "unidad", "unidades")} · ${plural(order.items.length, "producto", "productos")} · Pago por ${method}`;
  const whatsapp = whatsappUrl(order.customerPhone);

  // Al reenviar un pedido ya revisado, no debe decir que sigue pendiente
  const pending = order.status === "PENDIENTE_VERIFICACION";
  const status = STATUS_LABEL[order.status] ?? order.status;
  const title = pending ? "Pedido pendiente de verificar" : "Detalle del pedido";
  const intro = pending
    ? "Tienes un pedido nuevo pendiente. Revisa el pago y prepara los productos."
    : `Estos son los datos del pedido. Estado actual: ${status}.`;
  const warning = pending
    ? `Antes de marcarlo como pagado, confirma en tu app de ${method} que el dinero llegó. Una captura sola no prueba el pago.`
    : null;

  const rows: [string, string][] = [
    ["Cliente", order.customerName],
    ["Celular", order.customerPhone],
    ["Dirección", order.address],
    ["Distrito", order.district || "—"],
    ["Pago por", method],
    ["N.° de pedido", order.orderNumber],
    ["Fecha", date],
  ];

  const dataTable = rows
    .map(([label, value], i) => {
      const line = i === rows.length - 1 ? "" : "border-bottom:1px solid #e6edf6;";
      return (
        `<tr><td valign="top" width="34%" style="padding:9px 14px;${line}font-size:12px;font-weight:700;color:#64748b;">${label}</td>` +
        `<td valign="top" style="padding:9px 14px 9px 0;${line}font-size:14px;font-weight:700;color:#0f172a;word-break:break-word;">${escapeHtml(value)}</td></tr>`
      );
    })
    .join("");

  const button = (href: string, label: string, color: string) =>
    `<a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;margin:0 4px 10px;background:${color};color:#ffffff;border-radius:12px;padding:13px 22px;font-size:14px;font-weight:800;text-decoration:none;">${label}</a>`;

  const body = `
<p style="margin:0 0 6px;font-size:21px;font-weight:800;color:#0f172a;">${escapeHtml(greeting)}</p>
<p style="margin:0 0 18px;font-size:14.5px;color:#475569;line-height:1.6;">${escapeHtml(intro)}</p>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef4ff;border:1px solid #d3e2fb;border-radius:16px;">
<tr><td align="center" style="padding:16px 14px;">
<div style="font-size:11px;font-weight:800;letter-spacing:.14em;color:#64748b;">TOTAL DEL PEDIDO</div>
<div style="font-size:36px;font-weight:800;color:${BRAND_BLUE};line-height:1.25;">${money(order.total)}</div>
<div style="font-size:12.5px;color:#475569;">${escapeHtml(summary)}</div>
</td></tr></table>

${sectionTitle("Productos para preparar")}
<p style="margin:-4px 0 12px;font-size:12.5px;color:#64748b;line-height:1.5;">Copia el <b>SKU</b> y búscalo en <b>Panel &rarr; Productos</b>.</p>
${order.items.map(productCard).join("")}
${lowStockBlock(options.lowStock ?? [])}

${sectionTitle("Datos de entrega")}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;">${dataTable}</table>

<div style="margin-top:22px;text-align:center;">${button(panelLink, "Ver el pedido en el panel", BRAND_BLUE)}${whatsapp ? button(whatsapp, "Escribir al cliente", "#15803d") : ""}</div>
${options.receiptUrl ? `<p style="margin:2px 0 0;text-align:center;font-size:13px;"><a href="${escapeHtml(options.receiptUrl)}" target="_blank" style="color:${BRAND_BLUE};font-weight:700;">Ver la captura del pago</a></p>` : ""}
${warning ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#fff8e6;border:1px solid #fde7b0;border-radius:12px;"><tr><td style="padding:12px 14px;color:#8a4b08;font-size:12.5px;line-height:1.55;">${escapeHtml(warning)}</td></tr></table>` : ""}
`;

  const skuList = order.items.map((i) => `${i.sku ?? i.name} x${i.qty}`).join(", ");
  const html = emailFrame({
    title,
    subtitle: `${order.orderNumber} · ${date}`,
    preheader: `${order.customerName} · ${money(order.total)} · ${skuList}`,
    siteUrl: options.panelUrl,
    body,
  });

  const text = [
    greeting,
    "",
    intro,
    "",
    `TOTAL: ${money(order.total)} (${summary})`,
    "",
    "Productos para preparar:",
    ...order.items.map(
      (i) =>
        `- ${i.sku ? `SKU ${i.sku}` : "Sin SKU"} | ${i.qty} x ${i.name} | ${money(Number(i.price) * i.qty)}`,
    ),
    ...(options.lowStock?.length
      ? ["", "STOCK BAJO (toca reponer):", ...options.lowStock.map((p) => `- ${p.sku} ${p.name}: ${lowStockLabel(p)}`)]
      : []),
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    `Ver en el panel: ${panelLink}`,
    ...(options.receiptUrl ? [`Captura del pago: ${options.receiptUrl}`] : []),
    ...(warning ? ["", warning] : []),
  ].join("\n");

  const subject = pending
    ? `Pedido pendiente ${order.orderNumber} · ${money(order.total)}`
    : `Pedido ${order.orderNumber} · ${status} · ${money(order.total)}`;

  return { subject, html, text };
}
