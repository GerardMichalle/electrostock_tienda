// Ofertas: el precio anterior (tachado) guarda el precio normal. Al terminar la
// oferta, el precio vuelve a ese valor. Una sola sentencia SQL por operación;
// los datos van siempre como parámetros ($1, $2…), nunca dentro del texto SQL.
import { prisma } from "./prisma";

// Las columnas son "timestamp" en UTC (así las guarda Prisma)
const NOW_UTC = `(NOW() AT TIME ZONE 'UTC')`;

/** Aplica un descuento (%) sobre el precio normal de cada producto. */
export function applyDiscount(productIds: string[], percent: number, endsAt: Date | null) {
  const factor = (100 - percent) / 100;
  const ends = endsAt ? endsAt.toISOString().replace("Z", "") : null;
  return prisma.$executeRawUnsafe(
    `UPDATE "productos" SET
       "precio" = GREATEST(ROUND(
         (CASE WHEN "precio_anterior" > "precio" THEN "precio_anterior" ELSE "precio" END) * $2::numeric, 2), 0.01),
       "precio_anterior" = CASE WHEN "precio_anterior" > "precio" THEN "precio_anterior" ELSE "precio" END,
       "oferta_hasta" = $3::timestamp,
       "actualizado_en" = ${NOW_UTC}
     WHERE "id" = ANY($1::text[])`,
    productIds,
    factor,
    ends,
  );
}

/** Quita la oferta: el precio vuelve al normal. Sin ids, las que ya vencieron. */
export function endOffers(productIds?: string[]) {
  const where = productIds
    ? `"id" = ANY($1::text[])`
    : `"oferta_hasta" <= ${NOW_UTC}`;
  return prisma.$executeRawUnsafe(
    `UPDATE "productos" SET
       "precio" = CASE WHEN "precio_anterior" > "precio" THEN "precio_anterior" ELSE "precio" END,
       "precio_anterior" = NULL,
       "oferta_hasta" = NULL,
       "actualizado_en" = ${NOW_UTC}
     WHERE (${where}) AND ("precio_anterior" IS NOT NULL OR "oferta_hasta" IS NOT NULL)`,
    ...(productIds ? [productIds] : []),
  );
}

/** Revisa cada 5 minutos si alguna oferta venció (servidor de una sola instancia). */
export function scheduleOfferExpiry() {
  const run = () =>
    endOffers()
      .then((count) => {
        // eslint-disable-next-line no-console
        if (count > 0) console.log(`[ofertas] ${count} oferta(s) vencida(s): precio normal restaurado.`);
      })
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.error("[ofertas] No se pudieron cerrar las ofertas vencidas:", e);
      });
  void run();
  setInterval(run, 5 * 60 * 1000).unref();
}
