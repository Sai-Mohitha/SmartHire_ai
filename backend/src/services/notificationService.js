import nodemailer from "nodemailer";
import { config } from "../config/index.js";

/**
 * Sends an OTP code via email.
 * In development without SMTP credentials configured, the OTP is
 * logged to the console instead of being emailed.
 */
export async function sendOtpEmail(toEmail, code, purpose = "registration") {
  const subject =
    purpose === "reset"
      ? "SmartHire AI — Password Reset Code"
      : "SmartHire AI — Your Verification Code";

  const text = `Your SmartHire AI verification code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this, please ignore this email.`;

  if (!config.smtp.host) {
    console.log(`[OTP] Email to ${toEmail} (dev mode — not sent): ${code}`);
    return;
  }

  const transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
  });

  await transporter.sendMail({
    from: config.smtp.from || "SmartHire AI <noreply@smarthire.ai>",
    to: toEmail,
    subject,
    text,
  });
}

/**
 * Sends an OTP code via SMS (phone).
 * In development without SMS credentials, the OTP is logged to the console.
 */
export async function sendOtpSms(toPhone, code) {
  if (!config.sms.apiUrl) {
    console.log(`[OTP] SMS to ${toPhone} (dev mode — not sent): ${code}`);
    return;
  }

  await fetch(config.sms.apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.sms.apiKey}`,
    },
    body: JSON.stringify({
      to: toPhone,
      message: `Your SmartHire AI verification code is: ${code}. Expires in 10 minutes.`,
    }),
  });
}

/**
 * Determine whether an identifier is an email or phone.
 * @returns {"email" | "phone"}
 */
export function detectChannel(identifier) {
  return identifier.includes("@") ? "email" : "phone";
}

/**
 * Send OTP via the appropriate channel (email or phone).
 */
export async function sendOtp(identifier, code, purpose = "REGISTER") {
  const channel = detectChannel(identifier);
  if (channel === "email") {
    await sendOtpEmail(identifier, code, purpose === "RESET" ? "reset" : "registration");
  } else {
    await sendOtpSms(identifier, code);
  }
}
