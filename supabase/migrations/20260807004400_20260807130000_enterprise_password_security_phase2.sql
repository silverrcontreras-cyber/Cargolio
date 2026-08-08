/*
# Phase 2: Password Security

## Purpose
Enforce a strong password policy across the platform and prevent password reuse.
Does NOT affect existing users — no forced resets.

## New Table: password_history
- id            uuid PK
- user_id       uuid FK to auth.users ON DELETE CASCADE
- password_hash text NOT NULL  — Supabase Auth bcrypt hash of the password
- created_at    timestamptz DEFAULT now()

This stores the last 5 password hashes per user so we can prevent reuse.
We store the bcrypt hash (never plaintext). The hash is obtained from auth.users
at the time of password change.

## Security
- RLS enabled on password_history
- Users can only read/insert their own rows (auth.uid() = user_id)
- No UPDATE or DELETE policies — history rows are immutable from the client
- A trigger auto-prunes to the latest 5 entries after each insert

## Important Notes
1. Existing users are NOT affected. No password_force_reset changes.
2. The password_history table starts empty — existing users have no history
   until they change their password for the first time after this migration.
3. Password validation (length, complexity, common passwords, email/name checks)
   is enforced in the frontend and the edge function, not in the database.
*/

-- ── 1. Create password_history table ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS password_history (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_password_history_user_id ON password_history(user_id);
CREATE INDEX IF NOT EXISTS idx_password_history_created ON password_history(user_id, created_at DESC);

ALTER TABLE password_history ENABLE ROW LEVEL SECURITY;

-- Users can only read their own password history
DROP POLICY IF EXISTS "select_own_password_history" ON password_history;
CREATE POLICY "select_own_password_history" ON password_history FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

-- Users can insert rows for themselves (the edge function uses service role, bypassing RLS)
DROP POLICY IF EXISTS "insert_own_password_history" ON password_history;
CREATE POLICY "insert_own_password_history" ON password_history FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

-- No UPDATE or DELETE policies — history is immutable from the client side

-- ── 2. Auto-prune trigger: keep only the latest 5 entries per user ────────────

CREATE OR REPLACE FUNCTION prune_password_history()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count int;
BEGIN
  SELECT COUNT(*) INTO v_count FROM password_history WHERE user_id = NEW.user_id;
  IF v_count > 5 THEN
    DELETE FROM password_history
    WHERE user_id = NEW.user_id
      AND id NOT IN (
        SELECT id FROM password_history
        WHERE user_id = NEW.user_id
        ORDER BY created_at DESC
        LIMIT 5
      );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prune_password_history ON password_history;
CREATE TRIGGER trg_prune_password_history
AFTER INSERT ON password_history
FOR EACH ROW
EXECUTE FUNCTION prune_password_history();
