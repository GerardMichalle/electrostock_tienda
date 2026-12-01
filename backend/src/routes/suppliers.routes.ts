import { Router } from "express";
import { asyncHandler } from "../lib/errors";
import { requireAuth, requireRole } from "../middleware/auth";
import {
  listSuppliers,
  createSupplier,
  updateSupplier,
  deleteSupplier,
} from "../controllers/suppliers.controller";

const router = Router();

router.use(requireAuth);

router.get("/", requireRole("ADMIN", "STAFF"), asyncHandler(listSuppliers));
router.post("/", requireRole("ADMIN", "STAFF"), asyncHandler(createSupplier));
router.patch("/:id", requireRole("ADMIN", "STAFF"), asyncHandler(updateSupplier));
router.delete("/:id", requireRole("ADMIN"), asyncHandler(deleteSupplier));

export default router;
