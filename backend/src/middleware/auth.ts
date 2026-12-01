import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { HttpError } from "../lib/errors";
import { prisma } from "../lib/prisma";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("Falta la variable de entorno JWT_SECRET");
}
if (process.env.NODE_ENV === "production" && JWT_SECRET.startsWith("cambia-esto")) {
  // Esa clave está publicada en .env.example: cualquiera podría fabricar sesiones.
  throw new Error("JWT_SECRET sigue con el valor de ejemplo. Genera una clave propia.");
}
if (JWT_SECRET.length < 32) {
  // eslint-disable-next-line no-console
  console.warn("[SEGURIDAD] JWT_SECRET es corta. Usa al menos 32 caracteres aleatorios.");
}

export type AuthPayload = {
  userId: string;
  email: string;
  /** para el historial: quién movió el stock o cambió un pedido */
  name: string;
  role: "ADMIN" | "STAFF";
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export function signToken(user: { id: string; tokenVersion: number }): string {
  return jwt.sign({ userId: user.id, ver: user.tokenVersion }, JWT_SECRET as string, {
    algorithm: "HS256",
    expiresIn: "7d",
  });
}

/**
 * Valida el token y además consulta la base en cada petición: así un usuario
 * eliminado, desactivado, con otro rol o que cambió su contraseña pierde el
 * acceso al instante, sin esperar a que el token expire.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new HttpError(401, "No autenticado: falta el token.");
    }

    let payload: { userId?: unknown; ver?: unknown };
    try {
      payload = jwt.verify(header.slice("Bearer ".length), JWT_SECRET as string, {
        algorithms: ["HS256"],
      }) as { userId?: unknown; ver?: unknown };
    } catch {
      throw new HttpError(401, "Token inválido o expirado.");
    }
    if (typeof payload.userId !== "string") {
      throw new HttpError(401, "Token inválido o expirado.");
    }

    const user = await prisma.user.findUnique({ where: { id: payload.userId } });
    // Los tokens emitidos antes de esta versión no traen `ver`: equivalen a 0.
    if (!user || !user.active || (payload.ver ?? 0) !== user.tokenVersion) {
      throw new HttpError(401, "Tu sesión ya no es válida. Inicia sesión de nuevo.");
    }

    // El rol sale de la base, nunca del token.
    req.user = { userId: user.id, email: user.email, name: user.name, role: user.role };
    next();
  } catch (e) {
    next(e);
  }
}

export function requireRole(...roles: AuthPayload["role"][]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw new HttpError(403, "No tienes permisos para esta acción.");
    }
    next();
  };
}
