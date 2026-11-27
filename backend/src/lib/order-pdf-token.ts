// Enlace para que el CLIENTE descargue su boleta sin tener cuenta. El token es
// una firma del id del pedido: no se puede adivinar ni sirve para otro pedido,
// y no es un JWT (no vale como sesión del panel).
import crypto from "crypto";

export function orderPdfToken(orderId: string): string {
  return crypto
    .createHmac("sha256", process.env.JWT_SECRET as string)
    .update(`pdf-pedido:${orderId}`)
    .digest("base64url");
}

export function isValidOrderPdfToken(orderId: string, token: unknown): boolean {
  if (typeof token !== "string") return false;
  const expected = Buffer.from(orderPdfToken(orderId));
  const received = Buffer.from(token);
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}
