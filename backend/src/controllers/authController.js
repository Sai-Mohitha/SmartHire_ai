import { body } from "express-validator";
import { validate } from "../middleware/validate.js";
import * as authService from "../services/authService.js";
import { config } from "../config/index.js";

/* ── Cookie helper ─────────────────────────────────────────── */
function setAuthCookie(res, token) {
  res.cookie("access_token", token, {
    httpOnly: true,
    secure: config.nodeEnv === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

/* ── Password validation string ────────────────────────────── */
const PASSWORD_RULES =
  "Password must be at least 8 characters with uppercase, lowercase, number, and special character.";

/* ══════════════════════════════════════════════════════════════
   1. SEND OTP  — POST /api/auth/send-otp
   ══════════════════════════════════════════════════════════════ */
export const sendOtpValidators = [
  body("identifier").notEmpty().withMessage("Email or phone number is required"),
  body("purpose")
    .optional()
    .isIn(["REGISTER", "LOGIN", "RESET"])
    .withMessage("Purpose must be REGISTER, LOGIN, or RESET"),
];

export async function sendOtp(req, res, next) {
  try {
    const { identifier, purpose = "REGISTER" } = req.body;
    const { channel } = await authService.sendOtpForPurpose(identifier, purpose);
    return res.json({
      success: true,
      message: `Verification code sent to your ${channel}.`,
      channel,
    });
  } catch (err) {
    if (["EMAIL_EXISTS", "PHONE_EXISTS", "USER_NOT_FOUND"].includes(err.code)) {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
  }
}

/* ══════════════════════════════════════════════════════════════
   2. VERIFY OTP — POST /api/auth/verify-otp
   ══════════════════════════════════════════════════════════════ */
export const verifyOtpValidators = [
  body("identifier").notEmpty().withMessage("Email or phone number is required"),
  body("code").isLength({ min: 6, max: 6 }).withMessage("OTP must be 6 digits"),
  body("purpose")
    .optional()
    .isIn(["REGISTER", "LOGIN", "RESET"])
    .withMessage("Purpose must be REGISTER, LOGIN, or RESET"),
];

export async function verifyOtp(req, res, next) {
  try {
    const { identifier, code, purpose = "REGISTER" } = req.body;
    await authService.verifyOtpCode(identifier, code, purpose);
    return res.json({ success: true, message: "Verification successful." });
  } catch (err) {
    if (err.code === "INVALID_OTP") {
      return res.status(400).json({ success: false, message: err.message });
    }
    next(err);
  }
}

/* ══════════════════════════════════════════════════════════════
   3. REGISTER — POST /api/auth/register
   ══════════════════════════════════════════════════════════════ */
export const registerValidators = [
  body("name").trim().notEmpty().withMessage("Name is required"),
  body("identifier").notEmpty().withMessage("Email or phone number is required"),
  body("password").notEmpty().withMessage("Password is required"),
  body("confirmPassword").custom((value, { req }) => {
    if (value !== req.body.password) {
      throw new Error("Passwords do not match");
    }
    return true;
  }),
  body("role")
    .optional()
    .isIn(["CANDIDATE", "RECRUITER", "ADMIN"])
    .withMessage("Role must be CANDIDATE, RECRUITER, or ADMIN"),
];

export async function register(req, res, next) {
  try {
    const { name, identifier, password, confirmPassword, role } = req.body;

    if (password !== confirmPassword) {
      return res.status(400).json({ success: false, message: "Passwords do not match." });
    }

    const pwErrors = authService.validatePassword(password);
    if (pwErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Password must contain ${pwErrors.join(", ")}.`,
      });
    }

    const isEmail = identifier.includes("@");
    const params = {
      name,
      password,
      role,
      ...(isEmail ? { email: identifier } : { phone: identifier }),
    };

    const { user, token } = await authService.registerUser(params);
    setAuthCookie(res, token);
    return res.status(201).json({ success: true, user, token });
  } catch (err) {
    if (["EMAIL_EXISTS", "PHONE_EXISTS"].includes(err.code)) {
      return res.status(409).json({ success: false, message: err.message });
    }
    next(err);
  }
}

/* ══════════════════════════════════════════════════════════════
   4a. LOGIN (email + password) — POST /api/auth/login
   ══════════════════════════════════════════════════════════════ */
export const loginValidators = [
  body("email").isEmail().withMessage("A valid email is required"),
  body("password").notEmpty().withMessage("Password is required"),
];

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    const { user, token } = await authService.loginUser(email, password);
    setAuthCookie(res, token);
    return res.json({ success: true, user, token });
  } catch (err) {
    if (err.code === "INVALID_CREDENTIALS") {
      return res.status(401).json({ success: false, message: err.message });
    }
    next(err);
  }
}

/* ══════════════════════════════════════════════════════════════
   4b. LOGIN (phone + OTP) — POST /api/auth/login-phone
   ══════════════════════════════════════════════════════════════ */
export const loginPhoneValidators = [
  body("phone").notEmpty().withMessage("Phone number is required"),
  body("code").isLength({ min: 6, max: 6 }).withMessage("OTP must be 6 digits"),
];

export async function loginPhone(req, res, next) {
  try {
    const { phone, code } = req.body;
    const { user, token } = await authService.loginWithPhone(phone, code);
    setAuthCookie(res, token);
    return res.json({ success: true, user, token });
  } catch (err) {
    if (["USER_NOT_FOUND", "INVALID_OTP"].includes(err.code)) {
      return res.status(401).json({ success: false, message: err.message });
    }
    next(err);
  }
}

/* ══════════════════════════════════════════════════════════════
   5. FORGOT PASSWORD — POST /api/auth/forgot-password
   Sends an OTP to the user's email or phone for password reset.
   ══════════════════════════════════════════════════════════════ */
export const forgotPasswordValidators = [
  body("identifier").notEmpty().withMessage("Email or phone number is required"),
];

export async function forgotPassword(req, res, next) {
  try {
    const { identifier } = req.body;
    const { channel } = await authService.sendOtpForPurpose(identifier, "RESET");
    return res.json({
      success: true,
      message: `Password reset code sent to your ${channel}.`,
      channel,
    });
  } catch (err) {
    if (err.code === "USER_NOT_FOUND") {
      return res.status(404).json({ success: false, message: err.message });
    }
    next(err);
  }
}

/* ══════════════════════════════════════════════════════════════
   6. RESET PASSWORD — POST /api/auth/reset-password
   Verifies the OTP (if not already verified) and sets a new password.
   ══════════════════════════════════════════════════════════════ */
export const resetPasswordValidators = [
  body("identifier").notEmpty().withMessage("Email or phone number is required"),
  body("code").isLength({ min: 6, max: 6 }).withMessage("OTP must be 6 digits"),
  body("newPassword").notEmpty().withMessage("New password is required"),
  body("confirmPassword").custom((value, { req }) => {
    if (value !== req.body.newPassword) {
      throw new Error("Passwords do not match");
    }
    return true;
  }),
];

export async function resetPassword(req, res, next) {
  try {
    const { identifier, code, newPassword, confirmPassword } = req.body;

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ success: false, message: "Passwords do not match." });
    }

    const pwErrors = authService.validatePassword(newPassword);
    if (pwErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Password must contain ${pwErrors.join(", ")}.`,
      });
    }

    await authService.verifyOtpCode(identifier, code, "RESET");
    await authService.resetPassword(identifier, newPassword);

    return res.json({ success: true, message: "Password reset successfully. You can now log in." });
  } catch (err) {
    if (err.code === "INVALID_OTP") {
      return res.status(400).json({ success: false, message: err.message });
    }
    if (err.code === "USER_NOT_FOUND") {
      return res.status(404).json({ success: false, message: err.message });
    }
    next(err);
  }
}

/* ══════════════════════════════════════════════════════════════
   7. ME — GET /api/auth/me  (unchanged)
   ══════════════════════════════════════════════════════════════ */
export async function me(req, res, next) {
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

/* ══════════════════════════════════════════════════════════════
   8. LOGOUT — POST /api/auth/logout  (unchanged)
   ══════════════════════════════════════════════════════════════ */
export function logout(req, res) {
  res.clearCookie("access_token");
  return res.json({ success: true, message: "Logged out successfully." });
}
