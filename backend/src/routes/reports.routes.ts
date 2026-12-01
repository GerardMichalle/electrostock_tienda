import { Router } from "express";
import { asyncHandler } from "../lib/errors";
import { requireAuth, requireRole } from "../middleware/auth";
import { productsReport, salesReport } from "../controllers/reports.controller";

const router = Router();

// Costos y ganancias: solo ADMIN
router.use(requireAuth, requireRole("ADMIN"));

router.get("/sales", asyncHandler(salesReport));
router.get("/products", asyncHandler(productsReport));

export default router;
