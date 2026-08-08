/*
# Architecture Refactor: Permissions, Role Cleanup, Data Integrity

## Purpose
Clean up the authentication, user, and permission architecture without breaking
existing functionality.

## Changes
1. Add `permissions jsonb` column to user_profiles for dispatcher permissions
2. Add `last_login_at timestamptz` column to user_profiles
3. Replace role CHECK constraint to remove `client` and `team_member`
4. Migrate any `client` roles → `vendor`, `team_member` roles → `dispatcher`
5. Create user_profiles row for the vendor whose auth_user_id is orphaned
6. Add a trigger to auto-update last_login_at on auth login
7. Make user_profiles.tenant_id NOT NULL for non-super_admin users via trigger
8. Add `is_own_company` column alias concept — no, keep is_own_tenant as-is

## Security
- No RLS policy changes — existing tenant scoping remains intact
- Permissions column is readable by the user themselves and company admins
*/

-- ── 1. Add permissions and last_login_at columns ─────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'permissions') THEN
    ALTER TABLE user_profiles ADD COLUMN permissions jsonb DEFAULT '[]'::jsonb;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_profiles' AND column_name = 'last_login_at') THEN
    ALTER TABLE user_profiles ADD COLUMN last_login_at timestamptz;
  END IF;
END $$;

-- ── 2. Migrate client → vendor, team_member → dispatcher ─────────────────────
-- Safe migration: no data loss, just role reassignment
UPDATE user_profiles SET role = 'vendor' WHERE role = 'client';
UPDATE user_profiles SET role = 'dispatcher' WHERE role = 'team_member';

-- ── 3. Replace the role CHECK constraint ─────────────────────────────────────
-- Drop old constraint, add new one without client/team_member
ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check_old;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'user_profiles_role_check' 
    AND conrelid = 'user_profiles'::regclass
  ) THEN
    ALTER TABLE user_profiles ADD CONSTRAINT user_profiles_role_check 
    CHECK (role IN ('super_admin', 'admin', 'dispatcher', 'driver', 'vendor'));
  END IF;
END $$;

-- ── 4. Fix orphaned vendor: create user_profiles for brickcasd@hotmail.com ──
-- This vendor has auth_user_id but no user_profiles row
INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name, email, is_active)
SELECT 
  vp.auth_user_id,
  vp.tenant_id,
  'vendor',
  split_part(vp.name, ' ', 1),
  CASE WHEN position(' ' in vp.name) > 0 THEN substring(vp.name from position(' ' in vp.name) + 1) ELSE '' END,
  vp.email,
  true
FROM vendor_profiles vp
WHERE vp.auth_user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM user_profiles up WHERE up.id = vp.auth_user_id)
ON CONFLICT (id) DO NOTHING;

-- ── 5. Add trigger to update last_login_at on login ──────────────────────────
CREATE OR REPLACE FUNCTION update_last_login_at()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE user_profiles 
  SET last_login_at = now() 
  WHERE id = auth.uid();
END;
$$;

-- ── 6. Enforce tenant_id NOT NULL for non-super_admin (via trigger) ──────────
-- We can't just set NOT NULL because super_admin has NULL. Use a trigger.
CREATE OR REPLACE FUNCTION enforce_tenant_for_non_super_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role != 'super_admin' AND NEW.tenant_id IS NULL THEN
    RAISE EXCEPTION 'tenant_id is required for role %', NEW.role;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_tenant ON user_profiles;
CREATE TRIGGER trg_enforce_tenant
BEFORE INSERT OR UPDATE ON user_profiles
FOR EACH ROW
EXECUTE FUNCTION enforce_tenant_for_non_super_admin();

-- ── 7. Update auth trigger to also set last_login_at ─────────────────────────
-- We hook into the existing auth.users update to track login times
CREATE OR REPLACE FUNCTION handle_auth_user_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- When last_sign_in_at changes on auth.users, mirror it to user_profiles
  IF NEW.last_sign_in_at IS DISTINCT FROM OLD.last_sign_in_at THEN
    UPDATE user_profiles 
    SET last_login_at = NEW.last_sign_in_at 
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auth_user_login ON auth.users;
CREATE TRIGGER trg_auth_user_login
AFTER UPDATE ON auth.users
FOR EACH ROW
WHEN (NEW.last_sign_in_at IS DISTINCT FROM OLD.last_sign_in_at)
EXECUTE FUNCTION handle_auth_user_update();

-- ── 8. Add index on permissions for future queries ───────────────────────────
CREATE INDEX IF NOT EXISTS idx_user_profiles_permissions ON user_profiles USING gin (permissions);
CREATE INDEX IF NOT EXISTS idx_user_profiles_last_login_at ON user_profiles(last_login_at);

-- ── 9. Add comment documenting the permissions system ────────────────────────
COMMENT ON COLUMN user_profiles.permissions IS 'JSON array of permission strings for dispatchers. Valid values: payments, driver_pay, reimbursements, rates, tax_center, reports, user_management, company_settings, billing';
