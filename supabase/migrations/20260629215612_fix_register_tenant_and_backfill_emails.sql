/*
# Fix register_new_tenant RPC + Backfill Missing Emails

## Changes

### 1. register_new_tenant (updated)
- Now saves email to user_profiles (was missing — caused "No Email" in SuperAdmin Users)
- Auto-sets trial_starts_at / trial_ends_at based on platform_settings at registration time
- Initializes default app_settings branding row for the new tenant
- Validates that the platform-owner email (admin@cargolio.com) cannot be used

### 2. Backfill existing user_profiles.email from auth.users
- Fixes the super_admin profile whose email was NULL

### 3. Backfill Cargolio tenant email from its super_admin user
- Ensures the platform tenant record shows the correct admin email

### 4. new helper: get_tenant_admin_email(tenant_id)
- SECURITY DEFINER helper used by impersonate-tenant edge function
- Returns the email of the first 'admin' user in a given tenant
- Restricted to super_admin callers only
*/

-- ── Backfill user_profiles.email from auth.users ──────────────────────────────
UPDATE user_profiles up
SET email = au.email
FROM auth.users au
WHERE up.id = au.id AND (up.email IS NULL OR up.email = '');

-- ── Backfill Cargolio tenant email from its super_admin ───────────────────────
UPDATE tenants t
SET email = (
  SELECT au.email
  FROM auth.users au
  JOIN user_profiles up ON up.id = au.id
  WHERE up.role = 'super_admin'
  LIMIT 1
)
WHERE t.is_own_tenant = true AND (t.email IS NULL OR t.email = '');

-- ── Updated register_new_tenant ───────────────────────────────────────────────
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
BEGIN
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

  -- Read trial settings
  SELECT
    (COALESCE((SELECT value FROM platform_settings WHERE key = 'trial_enabled'), 'true') = 'true'),
    COALESCE((SELECT value::int FROM platform_settings WHERE key = 'trial_duration_days'), '30')::int
  INTO v_trial_enabled, v_trial_days;

  IF v_trial_enabled THEN
    v_trial_starts := now();
    v_trial_ends   := now() + (v_trial_days || ' days')::interval;
  END IF;

  -- Create tenant
  INSERT INTO tenants (name, slug, email, trial_starts_at, trial_ends_at)
  VALUES (p_company_name, p_company_slug, p_email, v_trial_starts, v_trial_ends)
  RETURNING id INTO v_tenant_id;

  -- Create admin user profile (include email)
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name, email)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name, p_email);

  -- Initialize default app_settings for the tenant
  INSERT INTO app_settings (key, value, tenant_id)
  VALUES
    ('company_name',    p_company_name,  v_tenant_id),
    ('company_slug',    p_company_slug,  v_tenant_id),
    ('timezone',        'America/New_York', v_tenant_id),
    ('date_format',     'MM/DD/YYYY',    v_tenant_id),
    ('currency',        'USD',           v_tenant_id),
    ('notifications_email', 'true',      v_tenant_id),
    ('notifications_sms',   'false',     v_tenant_id)
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object(
    'tenant_id', v_tenant_id,
    'role', 'admin',
    'trial_ends_at', v_trial_ends
  );
END;
$$;

-- ── Helper for Login As Company ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_tenant_admin_email(p_tenant_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only super_admin callers may call this
  IF (SELECT role FROM user_profiles WHERE id = auth.uid()) != 'super_admin' THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  RETURN (
    SELECT up.email
    FROM user_profiles up
    WHERE up.tenant_id = p_tenant_id
      AND up.role = 'admin'
      AND up.email IS NOT NULL AND up.email != ''
    ORDER BY up.created_at
    LIMIT 1
  );
END;
$$;
