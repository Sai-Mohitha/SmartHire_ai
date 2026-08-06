import { Router } from "express";
import passport from "passport";
import {
  sendOtp, sendOtpValidators,
  verifyOtp, verifyOtpValidators,
  register, registerValidators,
  login, loginValidators,
  loginPhone, loginPhoneValidators,
  forgotPassword, forgotPasswordValidators,
  resetPassword, resetPasswordValidators,
  me, logout,
} from "../controllers/authController.js";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/authenticate.js";
import { config } from "../config/index.js";
import { googleUpsertUser } from "../services/authService.js";

const router = Router();

/**
 * POST /api/auth/send-otp — send a 6-digit OTP to email or phone
 */
router.post("/send-otp", sendOtpValidators, validate, sendOtp);

/**
 * POST /api/auth/verify-otp — verify a 6-digit OTP
 */
router.post("/verify-otp", verifyOtpValidators, validate, verifyOtp);

/**
 * POST /api/auth/register — register a new user (after OTP verification)
 */
router.post("/register", registerValidators, validate, register);

/**
 * POST /api/auth/login — email + password login
 */
router.post("/login", loginValidators, validate, login);

/**
 * POST /api/auth/login-phone — phone + OTP login
 */
router.post("/login-phone", loginPhoneValidators, validate, loginPhone);

/**
 * POST /api/auth/forgot-password — send reset OTP
 */
router.post("/forgot-password", forgotPasswordValidators, validate, forgotPassword);

/**
 * POST /api/auth/reset-password — verify OTP + set new password
 */
router.post("/reset-password", resetPasswordValidators, validate, resetPassword);

/**
 * GET /api/auth/me — current user (requires JWT)
 */
router.get("/me", authenticate, me);

/**
 * POST /api/auth/logout — clear auth cookie
 */
router.post("/logout", logout);

/* ── Google OAuth (unchanged) ──────────────────────────────── */

router.get(
  "/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
);

router.get(
  "/google/callback",
  passport.authenticate("google", { session: false, failureRedirect: `${config.clientUrl}/index.html?auth=error` }),
  async (req, res) => {
    try {
      const { user, token } = await googleUpsertUser(req.user);
      const redirect = new URL(`${config.clientUrl}/index.html`);
      redirect.searchParams.set("token", token);
      redirect.searchParams.set("userId", String(user.id));
      redirect.searchParams.set("name", user.name);
      redirect.searchParams.set("role", user.role);
      res.redirect(redirect.toString());
    } catch {
      res.redirect(`${config.clientUrl}/index.html?auth=error`);
    }
  }
);

export default router;
