import { Router } from "express";
import { z } from "zod";
import { asyncHandler, HttpError } from "../lib/errors";
import { requireAuth, requireRole } from "../middleware/auth";
import { applyDiscount, endOffers } from "../lib/offers";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "STAFF"));

const ids = z.array(z.string().min(1).max(40)).min(1, "Elige al menos un producto.").max(1000);

const applySchema = z.object({
  productIds: ids,
  percent: z.number().int().min(1, "El descuento va de 1% a 90%.").max(90, "El descuento va de 1% a 90%."),
  endsAt: z.string().datetime({ offset: true }).nullable().optional(),
});

function parse<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Datos inválidos.");
  }
  return parsed.data;
}

router.post(
  "/apply",
  asyncHandler(async (req, res) => {
    const { productIds, percent, endsAt } = parse(applySchema, req.body);
    const end = endsAt ? new Date(endsAt) : null;
    if (end && end.getTime() <= Date.now()) {
      throw new HttpError(400, "La fecha de fin de la oferta debe ser futura.");
    }
    res.json({ updated: await applyDiscount(productIds, percent, end) });
  }),
);

router.post(
  "/end",
  asyncHandler(async (req, res) => {
    const { productIds } = parse(z.object({ productIds: ids }), req.body);
    res.json({ updated: await endOffers(productIds) });
  }),
);

export default router;
