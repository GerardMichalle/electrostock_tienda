import { Router } from "express";
import { asyncHandler } from "../lib/errors";
import { requireAuth, requireRole } from "../middleware/auth";
import { rateLimit } from "../middleware/rate-limit";
import {
  getNotifications,
  updateNotifications,
  sendTestNotification,
} from "../controllers/notifications.controller";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));

const testLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  message: "Ya enviaste varias pruebas. Espera unos minutos.",
});

router.get("/", asyncHandler(getNotifications));
router.patch("/", asyncHandler(updateNotifications));
router.post("/test", testLimiter, asyncHandler(sendTestNotification));

export default router;
