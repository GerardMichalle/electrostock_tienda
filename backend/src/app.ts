import express from "express";
import cors from "cors";
import path from "path";
import multer from "multer";
import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { HttpError } from "./lib/errors";
import { securityHeaders, uploadHeaders } from "./middleware/security-headers";

import authRoutes from "./routes/auth.routes";
import categoriesRoutes from "./routes/categories.routes";
import productsRoutes from "./routes/products.routes";
import ordersRoutes from "./routes/orders.routes";
import settingsRoutes from "./routes/settings.routes";
import usersRoutes from "./routes/users.routes";
import notificationsRoutes from "./routes/notifications.routes";
import inventoryRoutes from "./routes/inventory.routes";
import suppliersRoutes from "./routes/suppliers.routes";
import offersRoutes from "./routes/offers.routes";
import reportsRoutes from "./routes/reports.routes";

export function createApp() {
  const app = express();

  // En Railway/Render/Fly la app corre detrás de un proxy: confiar en el
  // primer salto para leer bien la IP del cliente (rate-limit) y el protocolo.
  // Si hay más proxies delante (p. ej. Cloudflare), ajusta TRUST_PROXY.
  app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));
  app.disable("x-powered-by");
  app.use(securityHeaders);

  // Orígenes permitidos para CORS. En producción DEBE venir de CORS_ORIGIN
  // (la URL real de Vercel, separadas por coma si son varias); en local cae a
  // localhost:3000. Se recortan espacios y se descartan valores vacíos.
  const corsOrigin = (process.env.CORS_ORIGIN?.trim() || "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  if (
    process.env.NODE_ENV === "production" &&
    corsOrigin.every((o) => o.includes("localhost"))
  ) {
    // eslint-disable-next-line no-console
    console.warn(
      `[CORS] En producción CORS_ORIGIN no apunta a un dominio real (${corsOrigin.join(
        ", ",
      )}). Configúralo con la URL de Vercel en las variables del backend.`,
    );
  }

  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Fotos de producto y comprobantes de pago servidos como archivos estáticos
  app.use(
    "/uploads",
    express.static(path.join(__dirname, "..", "uploads"), { setHeaders: uploadHeaders }),
  );

  app.get("/health", (_req, res) => res.json({ ok: true }));

  app.use("/api/auth", authRoutes);
  app.use("/api/categories", categoriesRoutes);
  app.use("/api/products", productsRoutes);
  app.use("/api/orders", ordersRoutes);
  app.use("/api/settings", settingsRoutes);
  app.use("/api/users", usersRoutes);
  app.use("/api/notifications", notificationsRoutes);
  app.use("/api/inventory", inventoryRoutes);
  app.use("/api/suppliers", suppliersRoutes);
  app.use("/api/offers", offersRoutes);
  app.use("/api/reports", reportsRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: "Ruta no encontrada." });
  });

  // Manejador de errores centralizado — siempre al final
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err instanceof multer.MulterError) {
      const message =
        err.code === "LIMIT_FILE_SIZE"
          ? "La imagen es muy pesada (máximo 8 MB)."
          : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE"
            ? "Enviaste demasiadas imágenes."
            : "No se pudo procesar el formulario.";
      res.status(400).json({ error: message });
      return;
    }
    // JSON mal formado o cuerpo demasiado grande (los lanza express.json)
    const bodyError = err as { type?: unknown; status?: unknown };
    if (typeof bodyError?.type === "string" && typeof bodyError.status === "number" && bodyError.status < 500) {
      res.status(bodyError.status).json({ error: "La solicitud no es válida." });
      return;
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      const known: Record<string, [number, string]> = {
        P2000: [400, "Uno de los datos es demasiado largo."],
        P2002: [409, "Ya existe un registro con esos datos."],
        P2003: [409, "No se puede: hay datos que dependen de este registro."],
        P2020: [400, "Un número está fuera del rango permitido."],
        P2025: [404, "El registro ya no existe."],
        P2034: [409, "Otro cambio ocurrió al mismo tiempo. Inténtalo de nuevo."],
      };
      const match = known[err.code];
      if (match) {
        res.status(match[0]).json({ error: match[1] });
        return;
      }
    }
    // eslint-disable-next-line no-console
    console.error(err);
    res.status(500).json({ error: "Error interno del servidor." });
  });

  return app;
}
