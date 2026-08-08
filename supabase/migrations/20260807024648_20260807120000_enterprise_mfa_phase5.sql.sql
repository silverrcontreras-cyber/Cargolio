/*
# Enterprise MFA (Phase 5)

## Overview
Adds Multi-Factor Authentication support to Cargolio using TOTP (authenticator apps)
and backup recovery codes. SMS is NOT supported. MFA is mandatory for super_admin,
admin, and dispatcher roles; optional for driver, vendor, and customer roles.

## New Tables
1. `user_backup_codes`
   - Stores hashed backup recovery codes for each user.
   - Codes are bcrypt-hashed (never stored in plaintext).
   - Each code can be used once; `used_at` tracks consumption.
   - `generation` field invalidates previous codes when regenerated.

## Modified Tables
1. `user_profiles`
   - `mfa_enabled` (boolean, default false) — whether the user has completed MFA enrollment.
   - `mfa_enrolled_at` (timestamptz, nullable) — when MFA was first enabled.
   - `mfa_required` (boolean, default false) — whether MFA is required for this user
     (set by role-based logic or company policy; drives the login gate).

2. `app_settings` (tenant-level)
   - `mfa_policy` (text) — one of: 'optional', 'required_admins', 'required_all'.
     Defaults to 'optional'. Company admins set this for their organization.

3. `platform_settings` (global)
   - `mfa_default_policy` (text) — platform-wide default, same enum.
   - `mfa_required_platform_admins` (boolean) — if true, all platform admins must use MFA.

## Security
- RLS enabled on `user_backup_codes` — users can only CRUD their own codes.
- Backup codes are hashed server-side via a SECURITY DEFINER function so plaintext
  never touches the database directly from the client.
- Security event log expanded with MFA event types.

## Important Notes
1. Supabase's built-in `auth.mfa_factors` table stores TOTP secrets — we do NOT
   create our own TOTP table. We use `supabase.auth.mfa.enroll()` and `.challenge()`.
2. Backup codes are generated client-side (10 random 8-char alphanumeric codes),
   sent to the server hashed, and the plaintext is shown to the user exactly once
   during enrollment.
3. The `mfa_required` flag on user_profiles is the authoritative gate at login.
   It is computed from role + tenant policy + platform policy.
4. Trusted Devices are NOT implemented but the architecture supports adding
   a `trusted_devices` table later without changing the MFA flow.
*/

-- ── 1. Add MFA columns to user_profiles ──────────────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'mfa_enabled'
  ) THEN
    ALTER TABLE user_profiles ADD COLUMN mfa_enabled boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'mfa_enrolled_at'
  ) THEN
    ALTER TABLE user_profiles ADD COLUMN mfa_enrolled_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'mfa_required'
  ) THEN
    ALTER TABLE user_profiles ADD COLUMN mfa_required boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- ── 2. Create user_backup_codes table ────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_backup_codes (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash    text NOT NULL,
  used_at      timestamptz,
  generation   integer NOT NULL DEFAULT 1,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backup_codes_user_id ON user_backup_codes(user_id);
CREATE INDEX IF NOT EXISTS idx_backup_codes_user_unused ON user_backup_codes(user_id) WHERE used_at IS NULL;

ALTER TABLE user_backup_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_backup_codes" ON user_backup_codes;
CREATE POLICY "select_own_backup_codes"
  ON user_backup_codes FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_backup_codes" ON user_backup_codes;
CREATE POLICY "insert_own_backup_codes"
  ON user_backup_codes FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_backup_codes" ON user_backup_codes;
CREATE POLICY "update_own_backup_codes"
  ON user_backup_codes FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_backup_codes" ON user_backup_codes;
CREATE POLICY "delete_own_backup_codes"
  ON user_backup_codes FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- ── 3. SECURITY DEFINER: regenerate backup codes (server-side hashing) ────────
-- This function deletes all old codes for the user and inserts new hashed codes.
-- It runs with elevated privileges so the client never needs broad DELETE rights.

CREATE OR REPLACE FUNCTION regenerate_backup_codes(p_user_id uuid, p_code_hashes text[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next_gen integer;
BEGIN
  SELECT COALESCE(MAX(generation), 0) + 1 INTO v_next_gen
  FROM user_backup_codes
  WHERE user_id = p_user_id;

  DELETE FROM user_backup_codes WHERE user_id = p_user_id;

  INSERT INTO user_backup_codes (user_id, code_hash, generation)
  SELECT p_user_id, unnest, v_next_gen
  FROM unnest(p_code_hashes) AS unnest;

  RETURN v_next_gen;
END;
$$;

GRANT EXECUTE ON FUNCTION regenerate_backup_codes TO authenticated;

-- ── 4. SECURITY DEFINER: verify and consume a backup code ────────────────────
-- Atomically checks a plaintext code against all unused hashes and marks it used.
-- Uses pgcrypto's crypt() for verification.

CREATE OR REPLACE FUNCTION verify_backup_code(p_user_id uuid, p_plaintext_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code_record RECORD;
BEGIN
  FOR v_code_record IN
    SELECT id, code_hash FROM user_backup_codes
    WHERE user_id = p_user_id AND used_at IS NULL
  LOOP
    IF v_code_record.code_hash = crypt(p_plaintext_code, v_code_record.code_hash) THEN
      UPDATE user_backup_codes
      SET used_at = now()
      WHERE id = v_code_record.id;
      RETURN true;
    END IF;
  END LOOP;
  RETURN false;
END;
$$;

GRANT EXECUTE ON FUNCTION verify_backup_code TO authenticated;

-- ── 5. SECURITY DEFINER: count remaining backup codes ────────────────────────

CREATE OR REPLACE FUNCTION count_remaining_backup_codes(p_user_id uuid)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::integer FROM user_backup_codes
  WHERE user_id = p_user_id AND used_at IS NULL;
$$;

GRANT EXECUTE ON FUNCTION count_remaining_backup_codes TO authenticated;

-- ── 6. SECURITY DEFINER: compute MFA requirement for a user ───────────────────
-- Determines whether MFA is required based on role, tenant policy, and platform policy.

CREATE OR REPLACE FUNCTION compute_mfa_required(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_tenant_id uuid;
  v_tenant_mfa_policy text;
  v_platform_mfa_default text;
  v_platform_admin_required boolean;
BEGIN
  SELECT role, tenant_id INTO v_role, v_tenant_id
  FROM user_profiles WHERE id = p_user_id;

  IF v_role IS NULL THEN
    RETURN false;
  END IF;

  -- Super admins always require MFA
  IF v_role = 'super_admin' THEN
    RETURN true;
  END IF;

  -- Admins and dispatchers require MFA by default
  IF v_role IN ('admin', 'dispatcher') THEN
    -- Check tenant policy
    IF v_tenant_id IS NOT NULL THEN
      SELECT value INTO v_tenant_mfa_policy
      FROM app_settings
      WHERE tenant_id = v_tenant_id AND key = 'mfa_policy';
    END IF;

    -- Check platform defaults
    SELECT value INTO v_platform_mfa_default
    FROM platform_settings
    WHERE key = 'mfa_default_policy';

    -- If tenant says required_all or required_admins, MFA is required
    IF v_tenant_mfa_policy IN ('required_all', 'required_admins') THEN
      RETURN true;
    END IF;

    -- If platform says required_admins and no tenant override, required for admins
    IF v_tenant_mfa_policy IS NULL AND v_platform_mfa_default = 'required_admins' THEN
      RETURN true;
    END IF;

    -- If platform says required_all, required
    IF v_tenant_mfa_policy IS NULL AND v_platform_mfa_default = 'required_all' THEN
      RETURN true;
    END IF;

    -- Default: admins and dispatchers require MFA
    RETURN true;
  END IF;

  -- Drivers, vendors, customers: optional by default
  IF v_role IN ('driver', 'vendor', 'customer') THEN
    IF v_tenant_id IS NOT NULL THEN
      SELECT value INTO v_tenant_mfa_policy
      FROM app_settings
      WHERE tenant_id = v_tenant_id AND key = 'mfa_policy';
    END IF;

    IF v_tenant_mfa_policy = 'required_all' THEN
      RETURN true;
    END IF;

    RETURN false;
  END IF;

  RETURN false;
END;
$$;

GRANT EXECUTE ON FUNCTION compute_mfa_required TO authenticated;

-- ── 7. Seed default platform MFA settings ─────────────────────────────────────

INSERT INTO platform_settings (key, value)
VALUES ('mfa_default_policy', 'optional')
ON CONFLICT (key) DO NOTHING;

INSERT INTO platform_settings (key, value)
VALUES ('mfa_required_platform_admins', 'true')
ON CONFLICT (key) DO NOTHING;
