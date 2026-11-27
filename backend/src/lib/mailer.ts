// Envío de correos con la API HTTPS de Resend (https://resend.com). No usa SMTP
// porque los proveedores de nube suelen bloquear esos puertos.

const DEFAULT_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "AMYTRONICS <onboarding@resend.dev>";

export type Attachment = {
  filename: string;
  content: Buffer;
  /** Imagen incrustada: el HTML la muestra con src="cid:<contentId>". */
  contentId?: string;
};

export type Mail = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: Attachment[];
  /** Evita que un reintento entregue el mismo correo dos veces. */
  idempotencyKey?: string;
};

export type SendResult = { ok: true } | { ok: false; error: string };

export const mailerConfigured = () => Boolean(process.env.RESEND_API_KEY?.trim());
export const mailerFrom = () => process.env.EMAIL_FROM?.trim() || DEFAULT_FROM;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Nunca lanza: devuelve el motivo si no se pudo enviar. */
export async function sendMail(mail: Mail): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, error: "Falta configurar RESEND_API_KEY en el servidor." };
  }

  const body = JSON.stringify({
    from: mailerFrom(),
    to: mail.to,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    attachments: mail.attachments?.map((a) => ({
      filename: a.filename,
      content: a.content.toString("base64"),
      ...(a.contentId ? { content_id: a.contentId } : {}),
    })),
  });

  let error = "No se pudo conectar con Resend.";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(process.env.RESEND_API_URL || DEFAULT_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          ...(mail.idempotencyKey ? { "Idempotency-Key": mail.idempotencyKey } : {}),
        },
        body,
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return { ok: true };

      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      error = `Resend respondió ${res.status}: ${data?.message ?? "sin detalle"}`;
      // Un 4xx (clave o remitente inválidos) no se arregla reintentando.
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      error = `No se pudo conectar con Resend (${(e as Error).message}).`;
    }
    if (attempt < 3) await wait(attempt * 1500);
  }
  return { ok: false, error: error.slice(0, 300) };
}
