/*
# SmartHire AI — Users table for real authentication

## Purpose
Creates the `users` table that the Express + Prisma backend uses for
JWT-based authentication, replacing the old localStorage-based fake login.
This table stores user credentials (bcrypt-hashed passwords), role, and
OAuth provider information.

## Table created
- `users`
  - `id` — auto-incrementing integer primary key
  - `name` — user's display name
  - `email` — unique email address (used for login)
  - `password` — bcrypt hash, nullable (null for Google OAuth users who
    don't have a local password)
  - `role` — CANDIDATE, RECRUITER, or ADMIN (defaults to CANDIDATE)
  - `provider` — LOCAL or GOOGLE (defaults to LOCAL)
  - `created_at` — row creation timestamp
  - `updated_at` — row update timestamp (auto-updated via trigger)

## Security (Row Level Security)
The `users` table contains password hashes and must NEVER be exposed through
the Supabase Data API (anon key). RLS is enabled with NO policies for anon —
the table is completely locked down through the PostgREST API layer. The
Express backend connects to PostgreSQL directly via Prisma using the database
URL, which bypasses RLS, so it can read and write user rows normally.

A trigger updates `updated_at` automatically on row modification.
*/

CREATE TABLE IF NOT EXISTS users (
  id         serial PRIMARY KEY,
  name       text NOT NULL,
  email      text UNIQUE NOT NULL,
  password   text,
  role       text NOT NULL DEFAULT 'CANDIDATE'
             CHECK (role IN ('CANDIDATE', 'RECRUITER', 'ADMIN')),
  provider   text NOT NULL DEFAULT 'LOCAL'
             CHECK (provider IN ('LOCAL', 'GOOGLE')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_role  ON users (role);

/* Auto-update updated_at on row modification */
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS users_updated_at ON users;
CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();
