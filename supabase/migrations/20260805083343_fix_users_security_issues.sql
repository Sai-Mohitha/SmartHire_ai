/*
# Fix two security advisor findings on the users table

## 1. Function search_path mutable
`update_updated_at_column` was created without an explicit search_path,
which means a malicious role could hijack function resolution. We recreate
it with `search_path = pg_catalog, public` so resolution is fixed.

## 2. RLS enabled, no policies
The `users` table stores password hashes and must NEVER be reachable
through the Supabase Data API (anon/authenticated roles). RLS was enabled
with zero policies, which is effectively deny-all — but the advisor flags
it. We add an explicit deny-all policy so the intent is documented and the
advisor is satisfied. The Express backend connects via Prisma using the
direct PostgreSQL connection (superuser/service role), which bypasses RLS
entirely, so backend access is unaffected.
*/

/* ── 1. Fix mutable search_path on the trigger function ─────────────── */

-- Drop and recreate with an explicit, immutable search_path.
-- The trigger on the table references the function by name, so we drop
-- the trigger first, recreate the function, then reattach the trigger.
DROP TRIGGER IF EXISTS users_updated_at ON users;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

/* ── 2. Add explicit deny-all policy on users ───────────────────────── */
-- The table is only accessed by the backend (Prisma, direct connection).
-- No anon or authenticated role should ever read or write it through the
-- Data API. A policy with USING (false) / WITH CHECK (false) makes the
-- deny-all intent explicit and clears the advisor warning.

DROP POLICY IF EXISTS users_deny_all_select ON users;
DROP POLICY IF EXISTS users_deny_all_insert ON users;
DROP POLICY IF EXISTS users_deny_all_update ON users;
DROP POLICY IF EXISTS users_deny_all_delete ON users;

CREATE POLICY users_deny_all_select ON users
  FOR SELECT TO anon, authenticated
  USING (false);

CREATE POLICY users_deny_all_insert ON users
  FOR INSERT TO anon, authenticated
  WITH CHECK (false);

CREATE POLICY users_deny_all_update ON users
  FOR UPDATE TO anon, authenticated
  USING (false)
  WITH CHECK (false);

CREATE POLICY users_deny_all_delete ON users
  FOR DELETE TO anon, authenticated
  USING (false);
