// Marco de marca de los correos de AMYTRONICS: logo, cabecera azul con curva y
// pie. HTML con tablas y estilos en línea (Gmail ignora casi todo lo demás).
import fs from "fs";
import path from "path";
import type { Attachment } from "../lib/mailer";

export const BRAND_BLUE = "#1554b3";
export const BRAND_NAVY = "#0b2a55";

/** TODO texto que escribe una persona pasa por aquí antes de entrar al HTML. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Las imágenes viajan DENTRO del correo (cid:), así no dependen de que la web
// esté publicada. `assets/` está junto a `src/` y `dist/`.
const IMAGE_DIR = path.join(__dirname, "..", "..", "assets", "email");
const IMAGES = [
  { contentId: "logo-amytronics", filename: "logo.png" },
  { contentId: "curva-amytronics", filename: "curva.png" },
  { contentId: "icono-pedido", filename: "icono-pedido.png" },
];

/** Imágenes que hay que adjuntar junto al HTML de `emailFrame`. */
export function brandImages(): Attachment[] {
  return IMAGES.flatMap(({ contentId, filename }) => {
    try {
      return [{ contentId, filename, content: fs.readFileSync(path.join(IMAGE_DIR, filename)) }];
    } catch {
      return []; // si faltara un archivo, el correo sale igual (con texto)
    }
  });
}

export function emailFrame(options: {
  title: string;
  subtitle: string;
  /** texto que se ve en la bandeja de entrada junto al asunto */
  preheader: string;
  siteUrl: string;
  /** HTML ya escapado */
  body: string;
}): string {
  const siteLabel = options.siteUrl.replace(/^https?:\/\//, "");
  return `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;padding:0;background:#eaf0f9;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eaf0f9;"><tr><td align="center" style="padding:24px 10px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:22px;overflow:hidden;box-shadow:0 12px 40px rgba(21,84,179,.14);">

<tr><td align="center" bgcolor="#ffffff" style="background:#ffffff;padding:18px 20px 12px;">
<img src="cid:logo-amytronics" width="232" alt="AMYTRONICS" style="display:block;margin:0 auto;width:232px;max-width:78%;height:auto;border:0;color:${BRAND_NAVY};font-size:26px;font-weight:800;">
</td></tr>

<tr><td align="center" bgcolor="${BRAND_BLUE}" style="background:${BRAND_BLUE};padding:24px 22px 6px;">
<img src="cid:icono-pedido" width="46" height="46" alt="" style="display:block;margin:0 auto 10px;border:0;">
<div style="color:#ffffff;font-size:24px;font-weight:800;line-height:1.2;">${escapeHtml(options.title)}</div>
<div style="color:#d6e4fb;font-size:13px;margin-top:8px;line-height:1.45;">${escapeHtml(options.subtitle)}</div>
</td></tr>
<tr><td style="font-size:0;line-height:0;"><img src="cid:curva-amytronics" width="560" alt="" style="display:block;width:100%;height:auto;border:0;"></td></tr>

<tr><td style="padding:6px 22px 24px;">${options.body}</td></tr>

<tr><td align="center" bgcolor="#f5f8fd" style="background:#f5f8fd;border-top:1px solid #e2e8f0;padding:18px 22px;">
<div style="font-size:13px;font-weight:800;color:${BRAND_NAVY};letter-spacing:.14em;">AMY<span style="color:#0a8fd1;">TRONICS</span></div>
<div style="font-size:10.5px;color:#64748b;letter-spacing:.18em;margin-top:3px;">CONECTA &bull; CREA &bull; INNOVA</div>
<div style="margin-top:8px;font-size:12px;"><a href="${escapeHtml(options.siteUrl)}" target="_blank" style="color:${BRAND_BLUE};text-decoration:none;font-weight:700;">${escapeHtml(siteLabel)}</a></div>
<div style="margin-top:6px;font-size:11px;color:#94a3b8;">Aviso automático de tu tienda</div>
</td></tr>

</table>
</td></tr></table>
</body></html>`;
}
