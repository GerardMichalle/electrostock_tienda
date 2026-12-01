import { Router } from "express";
import { asyncHandler } from "../lib/errors";
import { requireAuth, requireRole } from "../middleware/auth";
import { uploadReceipt } from "../middleware/upload";
import { rateLimit } from "../middleware/rate-limit";
import {
  createOrder,
  listOrders,
  getOrder,
  getOrderStats,
  getOrderReceiptPdf,
  getPublicOrderPdf,
  resendOrderNotification,
  updateOrderStatus,
  updateOrderNote,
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

const team = [requireAuth, requireRole("ADMIN", "STAFF")];

// Público — cliente final crea su pedido en el checkout y descarga su boleta
router.post("/", orderLimiter, uploadReceipt.single("receipt"), asyncHandler(createOrder));
router.get("/public/:id/pdf", asyncHandler(getPublicOrderPdf));

// Admin y personal (`/stats` va antes de `/:id`, si no lo tomaría como un id)
router.get("/", ...team, asyncHandler(listOrders));
router.get("/stats", ...team, asyncHandler(getOrderStats));
router.get("/:id", ...team, asyncHandler(getOrder));
router.get("/:id/receipt-pdf", ...team, asyncHandler(getOrderReceiptPdf));
router.post("/:id/notify", ...team, resendLimiter, asyncHandler(resendOrderNotification));
router.patch("/:id/status", ...team, asyncHandler(updateOrderStatus));
router.patch("/:id/note", ...team, asyncHandler(updateOrderNote));
// Borrar un pedido destruye el registro de una venta: solo ADMIN
router.delete("/:id", requireAuth, requireRole("ADMIN"), asyncHandler(deleteOrder));

export default router;
