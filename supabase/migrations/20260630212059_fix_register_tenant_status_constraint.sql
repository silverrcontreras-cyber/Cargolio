-- Drop the overly restrictive constraint and replace with the full set of statuses
ALTER TABLE tenants
  DROP CONSTRAINT IF EXISTS tenants_subscription_status_check;

ALTER TABLE tenants
  ADD CONSTRAINT tenants_subscription_status_check
  CHECK (subscription_status IN ('trial', 'active', 'expired', 'suspended', 'past_due', 'cancelled'));

-- Replace the register_new_tenant function to explicitly set subscription_status
CREATE OR REPLACE FUNCTION public.register_new_tenant(
  p_company_name  text,
  p_company_slug  text,
  p_admin_user_id uuid,
  p_first_name    text DEFAULT ''::text,
  p_last_name     text DEFAULT ''::text,
  p_email         text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant_id          uuid;
  v_existing_profile   uuid;
  v_trial_enabled      boolean := true;
  v_trial_days         int     := 30;
  v_trial_starts       timestamptz;
  v_trial_ends         timestamptz;
  v_status             text;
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

  -- Read trial settings from platform_settings
  SELECT
    (COALESCE((SELECT value FROM platform_settings WHERE key = 'trial_enabled'), 'true') = 'true'),
    COALESCE((SELECT value::int FROM platform_settings WHERE key = 'trial_duration_days'), '30')::int
  INTO v_trial_enabled, v_trial_days;

  IF v_trial_enabled THEN
    v_status       := 'trial';
    v_trial_starts := now();
    v_trial_ends   := now() + (v_trial_days || ' days')::interval;
  ELSE
    -- Trial disabled: tenant created without an active trial; admin must assign a plan
    v_status := 'trial';
  END IF;

  -- Create tenant with explicit subscription_status = 'trial'
  INSERT INTO tenants (
    name, slug, email,
    subscription_status, subscription_tier,
    trial_starts_at, trial_ends_at
  )
  VALUES (
    p_company_name, p_company_slug, p_email,
    v_status, 'trial',
    v_trial_starts, v_trial_ends
  )
  RETURNING id INTO v_tenant_id;

  -- Create admin user profile
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name, email)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name, p_email);

  -- Initialize default app_settings for the new tenant
  INSERT INTO app_settings (key, value, tenant_id)
  VALUES
    ('company_name',        p_company_name,      v_tenant_id),
    ('company_slug',        p_company_slug,      v_tenant_id),
    ('timezone',            'America/New_York',  v_tenant_id),
    ('date_format',         'MM/DD/YYYY',        v_tenant_id),
    ('currency',            'USD',               v_tenant_id),
    ('notifications_email', 'true',              v_tenant_id),
    ('notifications_sms',   'false',             v_tenant_id)
  ON CONFLICT DO NOTHING;

  -- Provision default integration provider rows
  PERFORM provision_new_tenant_defaults(v_tenant_id);

  RETURN jsonb_build_object(
    'tenant_id',    v_tenant_id,
    'role',         'admin',
    'trial_ends_at', v_trial_ends
  );
END;
$$;
