// Configuración de los avisos por correo (solo rol ADMIN).
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";
import { emailSchema } from "../lib/password";
import { mailerConfigured, mailerFrom, sendMail } from "../lib/mailer";
import { MAX_RECIPIENTS, resolveRecipients, splitEmails } from "../lib/order-notification";
import { escapeHtml } from "../utils/order-email";

const SETTINGS_ID = "main";

async function currentConfig() {
  const s = await prisma.storeSettings.findUnique({ where: { id: SETTINGS_ID } });
  return {
    notifyEnabled: s?.notifyEnabled ?? true,
    notifyName: s?.notifyName ?? "",
    notifyEmails: s?.notifyEmails ?? "",
    /** A quién se enviará de verdad (incluye el respaldo ORDER_NOTIFY_EMAIL). */
    recipients: resolveRecipients(s?.notifyEmails),
    mailerConfigured: mailerConfigured(),
    from: mailerFrom(),
  };
}

export async function getNotifications(_req: Request, res: Response) {
  res.json(await currentConfig());
}

const updateSchema = z.object({
  notifyEnabled: z.boolean(),
  notifyName: z.string().trim().max(60),
  notifyEmails: z.string().max(600),
});

export async function updateNotifications(req: Request, res: Response) {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  const emails = splitEmails(parsed.data.notifyEmails);
  const invalid = emails.find((e) => !emailSchema.safeParse(e).success);
  if (invalid) throw new HttpError(400, `«${invalid}» no es un correo válido.`);
  if (emails.length > MAX_RECIPIENTS) {
    throw new HttpError(400, `Máximo ${MAX_RECIPIENTS} correos.`);
  }

  const data = {
    notifyEnabled: parsed.data.notifyEnabled,
    notifyName: parsed.data.notifyName || null,
    notifyEmails: emails.join(", ") || null,
  };
  await prisma.storeSettings.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, ...data },
    update: data,
  });
  res.json(await currentConfig());
}

export async function sendTestNotification(_req: Request, res: Response) {
  const config = await currentConfig();
  if (!config.recipients.length) {
    throw new HttpError(400, "Primero guarda un correo de destino.");
  }
  const greeting = config.notifyName ? `Hola ${config.notifyName},` : "Hola,";
  const message =
    "Este es un correo de prueba de tu tienda AMYTRONICS. Si lo estás leyendo, los avisos de pedidos están funcionando.";
  const result = await sendMail({
    to: config.recipients,
    subject: "Prueba de avisos · AMYTRONICS",
    html: `<p><b>${escapeHtml(greeting)}</b></p><p>${message}</p>`,
    text: `${greeting}\n\n${message}`,
  });
  // 400: es un problema de configuración y el mensaje dice cuál.
  if (!result.ok) throw new HttpError(400, result.error);
  res.json({ ok: true, recipients: config.recipients });
}
