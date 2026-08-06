import bcrypt from "bcryptjs";
import { prisma } from "../config/prisma.js";

const OTP_TTL_MINUTES = 10;
const SALT_ROUNDS = 8;

/**
 * Generate a cryptographically-secure 6-digit OTP code.
 */
export function generateOtpCode() {
  const buf = new Uint8Array(4);
  crypto.getRandomValues(buf);
  const num = (buf[0] << 24 | buf[1] << 16 | buf[2] << 8 | buf[3]) >>> 0;
  return String(num % 1000000).padStart(6, "0");
}

/**
 * Delete all expired, unverified OTP rows.
 */
export async function cleanupExpiredOtps() {
  await prisma.otp.deleteMany({
    where: { expiresAt: { lt: new Date() }, verified: false },
  });
}

/**
 * Create a new OTP record for the given identifier (email or phone).
 * Expires after OTP_TTL_MINUTES. Deletes any previous unverified OTPs
 * for the same identifier + purpose first to prevent reuse.
 *
 * @returns {string} the plaintext OTP code (to send to the user)
 */
export async function createOtp(identifier, purpose = "REGISTER") {
  await cleanupExpiredOtps();

  await prisma.otp.deleteMany({
    where: { identifier, purpose, verified: false },
  });

  const code = generateOtpCode();
  const hashedCode = bcrypt.hashSync(code, SALT_ROUNDS);

  await prisma.otp.create({
    data: {
      identifier,
      code: hashedCode,
      purpose,
      expiresAt: new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000),
    },
  });

  return code;
}

/**
 * Verify the OTP code for the given identifier + purpose.
 * Marks the OTP as verified on success. Returns true/false.
 */
export async function verifyOtp(identifier, code, purpose = "REGISTER") {
  await cleanupExpiredOtps();

  const records = await prisma.otp.findMany({
    where: { identifier, purpose, verified: false },
    orderBy: { createdAt: "desc" },
  });

  for (const record of records) {
    if (bcrypt.compareSync(code, record.code)) {
      await prisma.otp.update({
        where: { id: record.id },
        data: { verified: true },
      });
      return true;
    }
  }

  return false;
}
