import { verifyToken } from "../utils/jwt.js";

/**
 * JWT authentication middleware.
 * Reads the token from the Authorization header (Bearer <token>)
 * or from an `access_token` cookie, verifies it, and attaches the
 * decoded payload to req.user.
 */
export function authenticate(req, res, next) {
  const header = req.headers.authorization;
  const cookieToken = req.cookies?.access_token;

  let token = null;
  if (header && header.startsWith("Bearer ")) {
    token = header.slice(7);
  } else if (cookieToken) {
    token = cookieToken;
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required. Please log in.",
    });
  }

  try {
    const decoded = verifyToken(token);
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token. Please log in again.",
    });
  }
}
