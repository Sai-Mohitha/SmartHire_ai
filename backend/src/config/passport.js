import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import passport from "passport";
import { config } from "./index.js";

/**
 * Configure Passport with Google OAuth 2.0 strategy.
 * Only configures if credentials are present — otherwise the
 * /api/auth/google route will return an error at runtime.
 */
export function configurePassport() {
  if (!config.google.clientId || !config.google.clientSecret) {
    // Silently skip — Google login will return a 500 if attempted
    return;
  }

  passport.use(
    new GoogleStrategy(
      {
        clientID: config.google.clientId,
        clientSecret: config.google.clientSecret,
        callbackURL: config.google.callbackUrl,
      },
      (accessToken, refreshToken, profile, done) => {
        // Pass the Google profile to the callback route handler
        return done(null, profile);
      }
    )
  );

  // We don't use sessions — JWT only. But Passport needs these stubs.
  passport.serializeUser((user, done) => done(null, user));
  passport.deserializeUser((user, done) => done(null, user));
}
