/*
# Add OTP table and phone column for production authentication

## Purpose
Upgrades SmartHire AI's authentication to support OTP-based registration,
phone+OTP login, and forgot-password flows. Adds a phone number column to
the existing `users` table and creates a new `otps` table that stores
6-digit one-time passwords with expiration timestamps.

## Changes to existing tables
- `users` — adds nullable `phone` column (text). Existing rows are unaffected.
  Users may register with either email or phone, so neither is strictly
  required at the column level; validation is enforced by the backend.

## New tables
- `otps`
  - `id` (serial, primary key)
  - `identifier` (text) — the email or phone number the OTP was sent to
  - `code` (text) — the 6-digit OTP code (bcrypt-hashed before storage)
  - `purpose` (text) — 'REGISTER' | 'LOGIN' | 'RESET'
  - `expires_at` (timestamptz) — when the OTP becomes invalid (10 minutes)
  - `verified` (boolean, default false) — marks the OTP as used after verification
  - `created_at` (timestamptz, default now())

## Security (Row Level Security)
- `otps` table contains hashed OTP codes and must NEVER be exposed through
  the Supabase Data API. RLS is enabled with explicit deny-all policies for
  anon and authenticated roles. The Express backend connects via Prisma
  using the direct PostgreSQL connection (service role), which bypasses RLS,
  so backend access is unaffected.

## Expired OTP cleanup
- A trigger function deletes expired, unverified OTP rows whenever a new
  OTP is inserted. This keeps the table from growing indefinitely without
  requiring a separate cron job. The backend also deletes expired rows
  explicitly before each generate/verify operation.
*/

-- ── 1. Add phone column to users ─────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'users' AND column_name = 'phone'
  ) THEN
    ALTER TABLE users ADD COLUMN phone text;
  END IF;
END $$;

-- ── 2. Create otps table ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS otps (
  id          serial PRIMARY KEY,
  identifier  text NOT NULL,
  code        text NOT NULL,
  purpose     text NOT NULL DEFAULT 'REGISTER'
              CHECK (purpose IN ('REGISTER', 'LOGIN', 'RESET')),
  expires_at  timestamptz NOT NULL,
  verified    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE otps ENABLE ROW LEVEL SECURITY;

-- Deny-all policies: only the backend (Prisma, direct connection) can access
DROP POLICY IF EXISTS otps_deny_all_select ON otps;
CREATE POLICY otps_deny_all_select ON otps
  FOR SELECT TO anon, authenticated
  USING (false);

DROP POLICY IF EXISTS otps_deny_all_insert ON otps;
CREATE POLICY otps_deny_all_insert ON otps
  FOR INSERT TO anon, authenticated
  WITH CHECK (false);

DROP POLICY IF EXISTS otps_deny_all_update ON otps;
CREATE POLICY otps_deny_all_update ON otps
  FOR UPDATE TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS otps_deny_all_delete ON otps;
CREATE POLICY otps_deny_all_delete ON otps
  FOR DELETE TO anon, authenticated
  USING (false);

CREATE INDEX IF NOT EXISTS idx_otps_identifier ON otps (identifier);
CREATE INDEX IF NOT EXISTS idx_otps_purpose ON otps (purpose);
CREATE INDEX IF NOT EXISTS idx_otps_expires_at ON otps (expires_at);

-- ── 3. Auto-cleanup trigger for expired OTPs ──────────────────
-- Removes expired unverified OTPs whenever a new row is inserted
CREATE OR REPLACE FUNCTION public.cleanup_expired_otps()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  DELETE FROM otps WHERE expires_at < now() AND verified = false;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS otps_cleanup_on_insert ON otps;
CREATE TRIGGER otps_cleanup_on_insert
  BEFORE INSERT ON otps
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.cleanup_expired_otps();
