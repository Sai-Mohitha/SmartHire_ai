import { prisma } from "../config/prisma.js";
import { hashPassword, comparePassword } from "../utils/password.js";
import { signToken } from "../utils/jwt.js";
import { sanitizeUser } from "../utils/sanitize.js";
import { createOtp, verifyOtp } from "./otpService.js";
import { sendOtp, detectChannel } from "./notificationService.js";

/* ── Password validation ──────────────────────────────────────
 * Enforces: min 8 chars, uppercase, lowercase, digit, special char.
 * Returns an array of error messages (empty if valid).
 */
export function validatePassword(password) {
  const errors = [];
  if (!password || password.length < 8) errors.push("at least 8 characters");
  if (!/[A-Z]/.test(password)) errors.push("an uppercase letter");
  if (!/[a-z]/.test(password)) errors.push("a lowercase letter");
  if (!/[0-9]/.test(password)) errors.push("a number");
  if (!/[!@#$%^&*()_+\-=[\]{};:'",<>./?\\|`~]/.test(password)) errors.push("a special character");
  return errors;
}

/* ── Send OTP for registration, login, or password reset ──── */
export async function sendOtpForPurpose(identifier, purpose = "REGISTER") {
  const channel = detectChannel(identifier);

  if (channel === "email") {
    if (purpose === "REGISTER") {
      const existing = await prisma.user.findUnique({ where: { email: identifier } });
      if (existing) {
        const err = new Error("An account with this email already exists.");
        err.code = "EMAIL_EXISTS";
        throw err;
      }
    } else if (purpose === "RESET") {
      const existing = await prisma.user.findUnique({ where: { email: identifier } });
      if (!existing) {
        const err = new Error("No account found with this email.");
        err.code = "USER_NOT_FOUND";
        throw err;
      }
    }
  } else {
    if (purpose === "REGISTER") {
      const existing = await prisma.user.findUnique({ where: { phone: identifier } });
      if (existing) {
        const err = new Error("An account with this phone number already exists.");
        err.code = "PHONE_EXISTS";
        throw err;
      }
    } else if (purpose === "RESET") {
      const existing = await prisma.user.findUnique({ where: { phone: identifier } });
      if (!existing) {
        const err = new Error("No account found with this phone number.");
        err.code = "USER_NOT_FOUND";
        throw err;
      }
    }
  }

  const code = await createOtp(identifier, purpose);
  await sendOtp(identifier, code, purpose);
  return { sent: true, channel };
}

/* ── Verify OTP without registering ────────────────────────── */
export async function verifyOtpCode(identifier, code, purpose = "REGISTER") {
  const valid = await verifyOtp(identifier, code, purpose);
  if (!valid) {
    const err = new Error("Invalid or expired verification code.");
    err.code = "INVALID_OTP";
    throw err;
  }
  return true;
}

/* ── Register a new user (after OTP is verified) ───────────── */
export async function registerUser({ name, email, phone, password, role }) {
  const channel = detectChannel(email || phone);
  const userIdentifier = email || phone;

  if (channel === "email") {
    const existing = await prisma.user.findUnique({ where: { email: userIdentifier } });
    if (existing) {
      const err = new Error("An account with this email already exists.");
      err.code = "EMAIL_EXISTS";
      throw err;
    }
  } else {
    const existing = await prisma.user.findUnique({ where: { phone: userIdentifier } });
    if (existing) {
      const err = new Error("An account with this phone number already exists.");
      err.code = "PHONE_EXISTS";
      throw err;
    }
  }

  const userData = {
    name,
    password: hashPassword(password),
    role: role || "CANDIDATE",
    provider: "LOCAL",
  };

  if (channel === "email") {
    userData.email = userIdentifier;
  } else {
    userData.email = userIdentifier + "@phone.smarthire.ai";
    userData.phone = userIdentifier;
  }

  const user = await prisma.user.create({ data: userData });
  const token = signToken(user);
  return { user: sanitizeUser(user), token };
}

/* ── Login with email + password ───────────────────────────── */
export async function loginUser(email, password) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.password) {
    const err = new Error("Invalid email or password.");
    err.code = "INVALID_CREDENTIALS";
    throw err;
  }

  const valid = comparePassword(password, user.password);
  if (!valid) {
    const err = new Error("Invalid email or password.");
    err.code = "INVALID_CREDENTIALS";
    throw err;
  }

  const token = signToken(user);
  return { user: sanitizeUser(user), token };
}

/* ── Login with phone + OTP ────────────────────────────────── */
export async function loginWithPhone(phone, otpCode) {
  const user = await prisma.user.findUnique({ where: { phone } });
  if (!user) {
    const err = new Error("No account found with this phone number.");
    err.code = "USER_NOT_FOUND";
    throw err;
  }

  const valid = await verifyOtp(phone, otpCode, "LOGIN");
  if (!valid) {
    const err = new Error("Invalid or expired verification code.");
    err.code = "INVALID_OTP";
    throw err;
  }

  const token = signToken(user);
  return { user: sanitizeUser(user), token };
}

/* ── Reset password (after OTP is verified) ────────────────── */
export async function resetPassword(identifier, newPassword) {
  const channel = detectChannel(identifier);
  const user = channel === "email"
    ? await prisma.user.findUnique({ where: { email: identifier } })
    : await prisma.user.findUnique({ where: { phone: identifier } });

  if (!user) {
    const err = new Error("No account found.");
    err.code = "USER_NOT_FOUND";
    throw err;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { password: hashPassword(newPassword) },
  });

  return true;
}

/* ── Google OAuth upsert (unchanged) ───────────────────────── */
export async function googleUpsertUser(profile) {
  const email = profile.emails[0].value;
  const name = profile.displayName || email.split("@")[0];

  let user = await prisma.user.findUnique({ where: { email } });

  if (user) {
    if (user.provider === "LOCAL") {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { provider: "GOOGLE", name },
      });
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { name },
      });
    }
  } else {
    user = await prisma.user.create({
      data: {
        name,
        email,
        password: null,
        role: "CANDIDATE",
        provider: "GOOGLE",
      },
    });
  }

  const token = signToken(user);
  return { user: sanitizeUser(user), token };
}

/* ── Fetch user by ID ──────────────────────────────────────── */
export async function getUserById(id) {
  const user = await prisma.user.findUnique({ where: { id } });
  return sanitizeUser(user);
}

/* ── Update user profile (role cannot be changed) ──────────── */
export async function updateUserProfile(id, updates) {
  const { name, email } = updates;

  if (email) {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.id !== id) {
      const err = new Error("That email is already in use.");
      err.code = "EMAIL_EXISTS";
      throw err;
    }
  }

  const data = {};
  if (name) data.name = name;
  if (email) data.email = email;

  const user = await prisma.user.update({ where: { id }, data });
  return sanitizeUser(user);
}
