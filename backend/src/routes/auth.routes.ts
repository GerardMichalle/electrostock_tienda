import { Router } from "express";
import { asyncHandler } from "../lib/errors";
import { login, me, updateProfile, changePassword } from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth";
import { rateLimit } from "../middleware/rate-limit";

const router = Router();

// Máximo 10 intentos FALLIDOS por IP cada 15 minutos (los correctos no gastan
// intentos: varias personas del equipo pueden compartir la misma IP).
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  onlyFailures: true,
  message: "Demasiados intentos de inicio de sesión. Espera 15 minutos.",
});

// Con una sesión robada no se puede adivinar la contraseña a fuerza de intentos.
const passwordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  onlyFailures: true,
  key: (req) => req.user!.userId,
  message: "Demasiados intentos con la contraseña. Espera 15 minutos.",
});

router.post("/login", loginLimiter, asyncHandler(login));
router.get("/me", requireAuth, asyncHandler(me));
router.patch("/me", requireAuth, passwordLimiter, asyncHandler(updateProfile));
router.patch("/password", requireAuth, passwordLimiter, asyncHandler(changePassword));

export default router;
