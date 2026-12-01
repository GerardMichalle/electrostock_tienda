import { Router } from "express";
import { asyncHandler } from "../lib/errors";
import { requireAuth, requireRole } from "../middleware/auth";
import {
  listInventory,
  createMovement,
  listMovements,
} from "../controllers/inventory.controller";

const router = Router();

router.use(requireAuth, requireRole("ADMIN", "STAFF"));

router.get("/", asyncHandler(listInventory));
router.get("/movements", asyncHandler(listMovements));
router.post("/:id/movements", asyncHandler(createMovement));

export default router;
