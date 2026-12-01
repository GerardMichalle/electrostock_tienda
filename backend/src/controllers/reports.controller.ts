// Reportes (solo ADMIN: incluyen costos y ganancias). Se calculan en la base
// con una consulta por reporte, sin descargar los pedidos al navegador.
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { HttpError } from "../lib/errors";

// Cuenta como venta cuando el pago ya se confirmó
const SOLD = `p."estado" IN ('PAGO_VERIFICADO', 'ENVIADO', 'ENTREGADO')`;
const LIMA_TIME = `((p."creado_en" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Lima')`;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.");
const MAX_DAYS = 3 * 366;

type Range = { from: Date; to: Date };

/** "2026-11-01" (día de Perú) → inicio de ese día en UTC. */
const limaStart = (value: string) => new Date(`${value}T00:00:00-05:00`);
/** Fecha para comparar con columnas "timestamp" guardadas en UTC. */
const utc = (date: Date) => date.toISOString().replace("Z", "");

/** Rango [desde, hasta] en días de Perú; `hasta` incluye todo ese día. */
function parseRange(from: unknown, to: unknown): Range {
  const parsed = z.object({ from: day, to: day }).safeParse({ from, to });
  if (!parsed.success) throw new HttpError(400, "Elige un rango de fechas válido.");
  const start = limaStart(parsed.data.from);
  const end = new Date(limaStart(parsed.data.to).getTime() + 86_400_000);
  const days = (end.getTime() - start.getTime()) / 86_400_000;
  if (Number.isNaN(days) || days < 1 || days > MAX_DAYS) {
    throw new HttpError(400, "El rango debe ir de 1 día a 3 años.");
  }
  return { from: start, to: end };
}

type Totals = {
  orders: number;
  units: number;
  revenue: number;
  profit: number;
  /** ventas de productos con costo registrado (la ganancia solo se mide ahí) */
  costedRevenue: number;
};

async function totals({ from, to }: Range): Promise<Totals> {
  const [row] = await prisma.$queryRawUnsafe<Totals[]>(
    `SELECT COUNT(DISTINCT p."id")::int AS "orders",
            COALESCE(SUM(d."cantidad"), 0)::int AS "units",
            COALESCE(SUM(d."precio" * d."cantidad"), 0)::float8 AS "revenue",
            COALESCE(SUM((d."precio" - d."precio_costo") * d."cantidad"), 0)::float8 AS "profit",
            COALESCE(SUM(d."precio" * d."cantidad") FILTER (WHERE d."precio_costo" IS NOT NULL), 0)::float8 AS "costedRevenue"
       FROM "pedidos" p JOIN "detalle_pedido" d ON d."pedido_id" = p."id"
      WHERE ${SOLD} AND p."creado_en" >= $1::timestamp AND p."creado_en" < $2::timestamp`,
    utc(from),
    utc(to),
  );
  return row;
}

type Bucket = { bucket: string; orders: number; revenue: number };

/** Ventas agrupadas por día o por mes (en hora de Perú). */
function series({ from, to }: Range, unit: "day" | "month") {
  return prisma.$queryRawUnsafe<Bucket[]>(
    `SELECT to_char(date_trunc($3, ${LIMA_TIME}), 'YYYY-MM-DD') AS "bucket",
            COUNT(DISTINCT p."id")::int AS "orders",
            COALESCE(SUM(d."precio" * d."cantidad"), 0)::float8 AS "revenue"
       FROM "pedidos" p JOIN "detalle_pedido" d ON d."pedido_id" = p."id"
      WHERE ${SOLD} AND p."creado_en" >= $1::timestamp AND p."creado_en" < $2::timestamp
      GROUP BY 1 ORDER BY 1`,
    utc(from),
    utc(to),
    unit,
  );
}

/**
 * Ventas de un periodo comparadas con otro (por defecto, el periodo anterior
 * de la misma duración). Más de 62 días se agrupa por mes.
 */
export async function salesReport(req: Request, res: Response) {
  const current = parseRange(req.query.from, req.query.to);
  const length = current.to.getTime() - current.from.getTime();
  const previous =
    req.query.cfrom || req.query.cto
      ? parseRange(req.query.cfrom, req.query.cto)
      : { from: new Date(current.from.getTime() - length), to: current.from };
  const unit = length > 62 * 86_400_000 ? "month" : "day";

  const [now, before, nowSeries, beforeSeries] = await Promise.all([
    totals(current),
    totals(previous),
    series(current, unit),
    series(previous, unit),
  ]);
  res.json({
    unit,
    current: { ...now, series: nowSeries },
    previous: { ...before, series: beforeSeries },
  });
}

type ProductSales = {
  productId: string;
  units: number;
  revenue: number;
  profit: number;
  missingCost: boolean;
  lastSaleAt: Date | null;
};

/**
 * Rendimiento de cada producto en el periodo: unidades, ventas, ganancia y la
 * última venta (de siempre). Sirve para los más vendidos, los más rentables y
 * los de baja rotación (con stock pero casi sin ventas).
 */
export async function productsReport(req: Request, res: Response) {
  const { from, to } = parseRange(req.query.from, req.query.to);
  const inRange = `p."creado_en" >= $1::timestamp AND p."creado_en" < $2::timestamp`;

  const [sales, products] = await Promise.all([
    prisma.$queryRawUnsafe<ProductSales[]>(
      `SELECT d."producto_id" AS "productId",
              COALESCE(SUM(d."cantidad") FILTER (WHERE ${inRange}), 0)::int AS "units",
              COALESCE(SUM(d."precio" * d."cantidad") FILTER (WHERE ${inRange}), 0)::float8 AS "revenue",
              COALESCE(SUM((d."precio" - d."precio_costo") * d."cantidad") FILTER (WHERE ${inRange}), 0)::float8 AS "profit",
              COALESCE(BOOL_OR(d."precio_costo" IS NULL) FILTER (WHERE ${inRange}), false) AS "missingCost",
              MAX(p."creado_en") AS "lastSaleAt"
         FROM "detalle_pedido" d JOIN "pedidos" p ON p."id" = d."pedido_id"
        WHERE ${SOLD} AND d."producto_id" IS NOT NULL
        GROUP BY d."producto_id"`,
      utc(from),
      utc(to),
    ),
    prisma.product.findMany({
      select: {
        id: true,
        name: true,
        sku: true,
        price: true,
        costPrice: true,
        stock: true,
        stockQty: true,
        createdAt: true,
      },
    }),
  ]);

  const byId = new Map(sales.map((s) => [s.productId, s]));
  res.json(
    products.map((p) => {
      const s = byId.get(p.id);
      return {
        ...p,
        units: s?.units ?? 0,
        revenue: s?.revenue ?? 0,
        profit: s?.profit ?? 0,
        missingCost: s?.missingCost ?? false,
        lastSaleAt: s?.lastSaleAt ?? null,
      };
    }),
  );
}
