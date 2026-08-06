import { Router } from "express";
import {
  getProfile,
  updateProfile,
  updateProfileValidators,
} from "../controllers/profileController.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/authenticate.js";

const router = Router();

// All profile routes require a valid JWT
router.use(authenticate);

/**
 * GET /api/profile — current user's profile
 */
router.get("/", getProfile);

/**
 * PUT /api/profile — update name / email (role is read-only)
 */
router.put("/", updateProfileValidators, validate, updateProfile);

export default router;
