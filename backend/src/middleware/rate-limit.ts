import type { NextFunction, Request, Response } from "express";
import { HttpError } from "../lib/errors";

/**
 * Límite de peticiones muy simple, en memoria y sin dependencias. Suficiente
 * para un backend de una sola instancia (frenar fuerza bruta y spam).
 * Si algún día se escala a varias instancias, reemplazar por un límite con
 * Redis (o el paquete `express-rate-limit` con store compartido).
 */
export function rateLimit(options: {
  windowMs: number;
  max: number;
  message?: string;
  /** Con qué se agrupa. Por defecto, la IP del cliente. */
  key?: (req: Request) => string;
  /** true = las peticiones que terminan bien no gastan intentos. */
  onlyFailures?: boolean;
}) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  // Borra las entradas vencidas para que la memoria no crezca sin fin.
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (now > entry.resetAt) hits.delete(key);
  }, options.windowMs).unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = options.key?.(req) ?? req.ip ?? req.socket.remoteAddress ?? "desconocido";
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + options.windowMs };
      hits.set(key, entry);
    }

    if (entry.count >= options.max) {
      throw new HttpError(
        429,
        options.message ?? "Demasiados intentos. Espera un momento e inténtalo de nuevo.",
      );
    }
    entry.count += 1;

    if (options.onlyFailures) {
      const counted = entry;
      res.on("finish", () => {
        if (res.statusCode < 400) counted.count -= 1;
      });
    }
    next();
  };
}
