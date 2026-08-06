import { body } from "express-validator";
import { validate } from "../middleware/validate.js";
import * as authService from "../services/authService.js";

/**
 * GET /api/profile
 * Returns the authenticated user's profile.
 */
export async function getProfile(req, res, next) {
  try {
    const user = await authService.getUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }
    return res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/profile
 * Updates the authenticated user's name and/or email.
 * Role cannot be changed through this endpoint.
 */
export const updateProfileValidators = [
  body("name").optional().trim().notEmpty().withMessage("Name cannot be empty"),
  body("email").optional().isEmail().withMessage("A valid email is required"),
];

export async function updateProfile(req, res, next) {
  try {
    const { name, email } = req.body;

    // Reject any attempt to change role
    if (req.body.role !== undefined) {
      return res.status(400).json({
        success: false,
        message: "Role cannot be changed.",
      });
    }

    const user = await authService.updateUserProfile(req.user.id, { name, email });
    return res.json({ success: true, user });
  } catch (err) {
    if (err.code === "EMAIL_EXISTS") {
      return res.status(409).json({ success: false, message: err.message });
    }
    next(err);
  }
}
