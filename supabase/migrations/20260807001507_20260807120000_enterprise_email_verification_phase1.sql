/*
# Phase 1: Mandatory Email Verification

## Purpose
Every new account must verify their email before becoming active and before
a tenant/workspace can be created. Existing users are backfilled as verified
so they are NOT affected.

## New Columns on user_profiles
- email_verified_at    timestamptz  — mirrors auth.users.email_confirmed_at for RLS-scoped queries
- verification_sent_at timestamptz — when the verification email was last sent
- verification_status  text        — 'pending' | 'verified' | 'expired'

## Modified Functions
- register_new_tenant(): now checks that the calling user's email is verified
  (auth.users.email_confirmed_at IS NOT NULL) before creating a tenant. Returns
  an error if unverified.

## New Triggers
- trg_email_verified: on auth.users UPDATE, when email_confirmed_at transitions
  from NULL to non-NULL, update user_profiles.verification_status = 'verified',
  email_verified_at = now().

## Backfill
- All existing user_profiles rows are set to verification_status = 'verified'
  and email_verified_at = COALESCE(their existing email_confirmed_at, now()).
  This ensures existing users are NOT locked out.

## Security
- No RLS policy changes (per requirements — RLS not in this phase).
- New columns are readable by existing user_profiles SELECT policies.
*/

-- ── 1. Add verification columns to user_profiles ─────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'email_verified_at') THEN
    ALTER TABLE user_profiles ADD COLUMN email_verified_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'verification_sent_at') THEN
    ALTER TABLE user_profiles ADD COLUMN verification_sent_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'verification_status') THEN
    ALTER TABLE user_profiles ADD COLUMN verification_status text NOT NULL DEFAULT 'pending'
      CHECK (verification_status IN ('pending', 'verified', 'expired'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_user_profiles_verification_status ON user_profiles(verification_status);

-- ── 2. Backfill existing users as verified ───────────────────────────────────
-- Existing users must NOT be affected. Mark them all as verified using their
-- actual email_confirmed_at from auth.users, or now() if already confirmed.

UPDATE user_profiles up
SET
  verification_status = 'verified',
  email_verified_at = COALESCE(
    (SELECT au.email_confirmed_at FROM auth.users au WHERE au.id = up.id),
    now()
  )
WHERE up.verification_status = 'pending'
  AND EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = up.id AND au.email_confirmed_at IS NOT NULL
  );

-- For any remaining existing users without a confirmed email in auth.users,
-- still mark them verified so they are not locked out (they were already using the platform).
UPDATE user_profiles up
SET
  verification_status = 'verified',
  email_verified_at = COALESCE(up.email_verified_at, now())
WHERE up.verification_status = 'pending'
  AND up.email_verified_at IS NULL;

-- ── 3. Trigger: mirror email_confirmed_at → user_profiles ─────────────────────

CREATE OR REPLACE FUNCTION handle_email_verified()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- When email_confirmed_at transitions from NULL to non-NULL, mark the profile verified
  IF OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL THEN
    UPDATE user_profiles
    SET verification_status = 'verified',
        email_verified_at = NEW.email_confirmed_at
    WHERE id = NEW.id;

    -- Also set verification_sent_at if it was never set (so we have a full record)
    UPDATE user_profiles
    SET verification_sent_at = COALESCE(verification_sent_at, NEW.created_at)
    WHERE id = NEW.id AND verification_sent_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_email_verified ON auth.users;
CREATE TRIGGER trg_email_verified
AFTER UPDATE ON auth.users
FOR EACH ROW
WHEN (NEW.email_confirmed_at IS DISTINCT FROM OLD.email_confirmed_at)
EXECUTE FUNCTION handle_email_verified();

-- ── 4. Update register_new_tenant to require email verification ───────────────

CREATE OR REPLACE FUNCTION register_new_tenant(
  p_company_name  text,
  p_company_slug  text,
  p_admin_user_id uuid,
  p_first_name    text DEFAULT '',
  p_last_name     text DEFAULT '',
  p_email         text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_id          uuid;
  v_existing_profile   uuid;
  v_trial_enabled      boolean := true;
  v_trial_days         int     := 30;
  v_trial_starts       timestamptz;
  v_trial_ends         timestamptz;
  v_email_confirmed    timestamptz;
BEGIN
  -- ── Email verification gate ──────────────────────────────────────────────
  -- The calling user MUST have a verified email before a tenant can be created.
  SELECT email_confirmed_at INTO v_email_confirmed
  FROM auth.users WHERE id = p_admin_user_id;

  IF v_email_confirmed IS NULL THEN
    RETURN jsonb_build_object(
      'error',
      'Please verify your email before creating your workspace.',
      'code', 'email_not_verified'
    );
  END IF;

  -- Block platform-owner email
  IF lower(trim(p_email)) = 'admin@cargolio.com' THEN
    RETURN jsonb_build_object(
      'error',
      'This email belongs to the Platform Owner and cannot be used to create a company.'
    );
  END IF;

  -- Check slug availability
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = p_company_slug) THEN
    RETURN jsonb_build_object('error', 'Company URL already taken. Please choose another.');
  END IF;

  -- Check user doesn't already have a profile
  SELECT id INTO v_existing_profile FROM user_profiles WHERE id = p_admin_user_id;
  IF FOUND THEN
    RETURN jsonb_build_object('error', 'User already has a profile.');
  END IF;

  -- Read trial settings from platform_settings
  SELECT
    (COALESCE((SELECT value FROM platform_settings WHERE key = 'trial_enabled'), 'true') = 'true'),
    COALESCE((SELECT value::int FROM platform_settings WHERE key = 'trial_duration_days'), '30')::int
  INTO v_trial_enabled, v_trial_days;

  IF v_trial_enabled THEN
    v_trial_starts := now();
    v_trial_ends   := now() + (v_trial_days || ' days')::interval;
  END IF;

  -- Create tenant (with email and trial dates)
  INSERT INTO tenants (name, slug, email, trial_starts_at, trial_ends_at)
  VALUES (p_company_name, p_company_slug, p_email, v_trial_starts, v_trial_ends)
  RETURNING id INTO v_tenant_id;

  -- Create admin user profile (include email + verification status)
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name, email,
                             verification_status, email_verified_at)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name, p_email,
          'verified', v_email_confirmed);

  -- Initialize default app_settings for the new tenant (blank workspace)
  INSERT INTO app_settings (key, value, tenant_id)
  VALUES
    ('company_name',         p_company_name,     v_tenant_id),
    ('company_slug',         p_company_slug,     v_tenant_id),
    ('timezone',             'America/New_York',  v_tenant_id),
    ('date_format',          'MM/DD/YYYY',        v_tenant_id),
    ('currency',             'USD',               v_tenant_id),
    ('notifications_email',  'true',              v_tenant_id),
    ('notifications_sms',    'false',             v_tenant_id)
  ON CONFLICT DO NOTHING;

  -- Provision default integration provider rows for the new tenant
  PERFORM provision_new_tenant_defaults(v_tenant_id);

  RETURN jsonb_build_object(
    'tenant_id', v_tenant_id,
    'role', 'admin',
    'trial_ends_at', v_trial_ends
  );
END;
$$;

-- ── 5. Helper function to record verification email sent ────────────────────
-- Called by the frontend after signUp or resend to track when the email was sent.

CREATE OR REPLACE FUNCTION record_verification_sent(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE user_profiles
  SET verification_sent_at = now(),
      verification_status = CASE
        WHEN verification_status = 'verified' THEN 'verified'
        ELSE 'pending'
      END
  WHERE id = p_user_id;

  -- If no profile row exists yet (user just signed up, profile not created),
  -- this is a no-op — the trigger on auth.users will handle it when they verify.
END;
$$;
