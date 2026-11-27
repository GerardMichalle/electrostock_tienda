import { Router } from "express";
import { asyncHandler } from "../lib/errors";
import { requireAuth, requireRole } from "../middleware/auth";
import {
  listUsers,
  createUser,
  updateUser,
  deleteUser,
} from "../controllers/users.controller";

const router = Router();

// Todo este router es exclusivo del rol ADMIN.
router.use(requireAuth, requireRole("ADMIN"));

router.get("/", asyncHandler(listUsers));
router.post("/", asyncHandler(createUser));
router.patch("/:id", asyncHandler(updateUser));
router.delete("/:id", asyncHandler(deleteUser));

export default router;
