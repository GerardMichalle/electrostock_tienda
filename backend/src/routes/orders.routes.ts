import { Router } from "express";
import { asyncHandler } from "../lib/errors";
import { requireAuth, requireRole } from "../middleware/auth";
import { uploadReceipt } from "../middleware/upload";
import { rateLimit } from "../middleware/rate-limit";
import {
  createOrder,
  listOrders,
  getOrder,
  getOrderReceiptPdf,
  getPublicOrderPdf,
  resendOrderNotification,
  updateOrderStatus,
  deleteOrder,
} from "../controllers/orders.controller";

const router = Router();

// Frena el spam de pedidos falsos (va ANTES de recibir el archivo). Margen
// amplio porque en redes móviles muchos clientes comparten la misma IP.
const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message:
    "Recibimos demasiados pedidos desde tu conexión. Espera unos minutos o escríbenos por WhatsApp.",
});

// Reenvíos de aviso: protege la cuota de correos.
const resendLimiter = rateLimit({ windowMs: 10 * 60 * 1000, max: 20 });

// Público — cliente final crea su pedido en el checkout y descarga su boleta
router.post("/", orderLimiter, uploadReceipt.single("receipt"), asyncHandler(createOrder));
router.get("/public/:id/pdf", asyncHandler(getPublicOrderPdf));

// Admin y personal
router.get("/", requireAuth, requireRole("ADMIN", "STAFF"), asyncHandler(listOrders));
router.get("/:id", requireAuth, requireRole("ADMIN", "STAFF"), asyncHandler(getOrder));
router.get(
  "/:id/receipt-pdf",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(getOrderReceiptPdf)
);
router.post(
  "/:id/notify",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  resendLimiter,
  asyncHandler(resendOrderNotification)
);
router.patch(
  "/:id/status",
  requireAuth,
  requireRole("ADMIN", "STAFF"),
  asyncHandler(updateOrderStatus)
);
// Borrar un pedido destruye el registro de una venta: solo ADMIN
router.delete("/:id", requireAuth, requireRole("ADMIN"), asyncHandler(deleteOrder));

export default router;
