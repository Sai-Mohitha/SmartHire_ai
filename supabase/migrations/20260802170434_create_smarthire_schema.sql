/*
# SmartHire AI — Core database schema

## Purpose
Turns SmartHire AI from a front-end-only demo (hardcoded arrays + localStorage
fake login) into a real application backed by a Supabase database. Stores user
profiles, mock-interview sessions with AI skill scores, an activity log for the
admin dashboard, and contact-form submissions from the landing page.

## Tables created
1. profiles  — one row per user (candidate / recruiter / admin). Holds the
   display name, role, company (recruiters only), and active/inactive status.
   The primary key `id` is a plain uuid (NOT tied to auth.users) so the app can
   work without Supabase Auth — the front-end treats this id as the "logged-in
   user" and stores it in localStorage after login.
2. interviews — mock-interview sessions. Each belongs to a candidate profile
   (candidate_id) and optionally to a recruiter profile (recruiter_id). Stores
   the interview title, date, overall score, per-skill scores
   (technical, communication, problem_solving, confidence), and a status
   (completed / in_review / shortlisted / rejected).
3. activity_log — admin dashboard feed. Icon + text + relative-time label for
   recent platform events.
4. contact_messages — submissions from the landing-page contact form.

## Security (Row Level Security)
This app has NO Supabase sign-in screen — the front end uses the anon key for
everything and manages "login" itself (name + email + role pick, stored in
localStorage). Per the database skill's rules for a no-auth app, EVERY policy on
EVERY table is scoped `TO anon, authenticated` so the anon-key client can read
and write its own data. RLS is enabled on all four tables.

## Seed data
Seeds each table with the exact demo content the front end was previously
hardcoding (candidate skills, interview history, recruiter candidate pool, admin
user list, recruiter list, activity feed). This keeps the dashboards looking
identical before and after the database switch.
*/

/* =========================================================================
   1. PROFILES
   ========================================================================= */
CREATE TABLE IF NOT EXISTS profiles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  email       text NOT NULL,
  role        text NOT NULL CHECK (role IN ('candidate','recruiter','admin')),
  company     text,
  status      text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Inactive')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_profiles" ON profiles;
CREATE POLICY "anon_select_profiles" ON profiles FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_profiles" ON profiles;
CREATE POLICY "anon_insert_profiles" ON profiles FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_profiles" ON profiles;
CREATE POLICY "anon_update_profiles" ON profiles FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_profiles" ON profiles;
CREATE POLICY "anon_delete_profiles" ON profiles FOR DELETE
  TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles (email);
CREATE INDEX IF NOT EXISTS idx_profiles_role  ON profiles (role);

/* =========================================================================
   2. INTERVIEWS
   ========================================================================= */
CREATE TABLE IF NOT EXISTS interviews (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title           text NOT NULL,
  candidate_id    uuid REFERENCES profiles(id) ON DELETE CASCADE,
  recruiter_id    uuid REFERENCES profiles(id) ON DELETE SET NULL,
  interview_date  date NOT NULL,
  score           integer NOT NULL DEFAULT 0,
  technical       integer NOT NULL DEFAULT 0,
  communication   integer NOT NULL DEFAULT 0,
  problem_solving integer NOT NULL DEFAULT 0,
  confidence      integer NOT NULL DEFAULT 0,
  status          text NOT NULL DEFAULT 'Completed'
                  CHECK (status IN ('Completed','In Review','Shortlisted','Rejected')),
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE interviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_interviews" ON interviews;
CREATE POLICY "anon_select_interviews" ON interviews FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_interviews" ON interviews;
CREATE POLICY "anon_insert_interviews" ON interviews FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_interviews" ON interviews;
CREATE POLICY "anon_update_interviews" ON interviews FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_interviews" ON interviews;
CREATE POLICY "anon_delete_interviews" ON interviews FOR DELETE
  TO anon, authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_interviews_candidate ON interviews (candidate_id);
CREATE INDEX IF NOT EXISTS idx_interviews_status    ON interviews (status);

/* =========================================================================
   3. ACTIVITY LOG
   ========================================================================= */
CREATE TABLE IF NOT EXISTS activity_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  icon        text NOT NULL DEFAULT '✅',
  text        text NOT NULL,
  time_label  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_activity" ON activity_log;
CREATE POLICY "anon_select_activity" ON activity_log FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_activity" ON activity_log;
CREATE POLICY "anon_insert_activity" ON activity_log FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_activity" ON activity_log;
CREATE POLICY "anon_delete_activity" ON activity_log FOR DELETE
  TO anon, authenticated USING (true);

/* =========================================================================
   4. CONTACT MESSAGES
   ========================================================================= */
CREATE TABLE IF NOT EXISTS contact_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  email       text NOT NULL,
  message     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE contact_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_contacts" ON contact_messages;
CREATE POLICY "anon_select_contacts" ON contact_messages FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_contacts" ON contact_messages;
CREATE POLICY "anon_insert_contacts" ON contact_messages FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_contacts" ON contact_messages;
CREATE POLICY "anon_delete_contacts" ON contact_messages FOR DELETE
  TO anon, authenticated USING (true);

/* =========================================================================
   5. SEED DATA — mirrors the hardcoded front-end demo content
   ========================================================================= */

-- Candidate + recruiter + admin profiles
INSERT INTO profiles (name, email, role, company, status) VALUES
  ('Ananya Sharma','ananya@mail.com','candidate',NULL,'Active'),
  ('Rahul Kumar','rahul@mail.com','candidate',NULL,'Active'),
  ('Priya Singh','priya@mail.com','candidate',NULL,'Inactive'),
  ('Meera Nair','meera@mail.com','recruiter','Infosys','Active'),
  ('Vikram Mehta','vikram@mail.com','recruiter','TCS','Active'),
  ('Sneha Iyer','sneha@mail.com','recruiter','Wipro','Inactive'),
  ('Arjun Reddy','arjun@mail.com','admin',NULL,'Active')
ON CONFLICT DO NOTHING;

-- Candidate interview history (shown on candidate dashboard + history table)
INSERT INTO interviews (title, candidate_id, recruiter_id, interview_date, score, technical, communication, problem_solving, confidence, status)
SELECT 'Python Developer Interview', c.id, NULL, '2026-07-22', 82, 85, 78, 80, 84, 'Completed'
FROM profiles c WHERE c.email = 'ananya@mail.com'
ON CONFLICT DO NOTHING;

INSERT INTO interviews (title, candidate_id, recruiter_id, interview_date, score, technical, communication, problem_solving, confidence, status)
SELECT 'Full Stack Developer Interview', c.id, NULL, '2026-07-19', 76, 80, 72, 74, 78, 'Completed'
FROM profiles c WHERE c.email = 'ananya@mail.com'
ON CONFLICT DO NOTHING;

INSERT INTO interviews (title, candidate_id, recruiter_id, interview_date, score, technical, communication, problem_solving, confidence, status)
SELECT 'Data Analyst Interview', c.id, NULL, '2026-07-15', 71, 74, 68, 70, 72, 'Completed'
FROM profiles c WHERE c.email = 'ananya@mail.com'
ON CONFLICT DO NOTHING;

-- Recruiter-side candidate pool entries (shortlisted / in_review / rejected)
INSERT INTO interviews (title, candidate_id, recruiter_id, interview_date, score, technical, communication, problem_solving, confidence, status)
SELECT 'Python Developer Assessment', c.id, r.id, '2026-07-20', 84, 86, 82, 80, 88, 'Shortlisted'
FROM profiles c, profiles r WHERE c.email = 'ananya@mail.com' AND r.email = 'meera@mail.com'
ON CONFLICT DO NOTHING;

INSERT INTO interviews (title, candidate_id, recruiter_id, interview_date, score, technical, communication, problem_solving, confidence, status)
SELECT 'Full Stack Developer Assessment', c.id, r.id, '2026-07-18', 78, 80, 76, 78, 78, 'In Review'
FROM profiles c, profiles r WHERE c.email = 'rahul@mail.com' AND r.email = 'meera@mail.com'
ON CONFLICT DO NOTHING;

INSERT INTO interviews (title, candidate_id, recruiter_id, interview_date, score, technical, communication, problem_solving, confidence, status)
SELECT 'Data Analyst Assessment', c.id, r.id, '2026-07-16', 72, 74, 70, 72, 72, 'In Review'
FROM profiles c, profiles r WHERE c.email = 'priya@mail.com' AND r.email = 'meera@mail.com'
ON CONFLICT DO NOTHING;

INSERT INTO interviews (title, candidate_id, recruiter_id, interview_date, score, technical, communication, problem_solving, confidence, status)
SELECT 'Backend Developer Assessment', c.id, r.id, '2026-07-14', 69, 70, 66, 70, 70, 'Rejected'
FROM profiles c, profiles r WHERE c.email = 'rahul@mail.com' AND r.email = 'vikram@mail.com'
ON CONFLICT DO NOTHING;

-- Activity log (admin dashboard feed)
INSERT INTO activity_log (icon, text, time_label) VALUES
  ('👤','New candidate registered','2 minutes ago'),
  ('🗂️','Recruiter created interview template','18 minutes ago'),
  ('✅','Interview completed','1 hour ago'),
  ('📑','Report generated','3 hours ago')
ON CONFLICT DO NOTHING;
