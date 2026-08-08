-- Add lifetime access flag to tenants
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS trial_lifetime_access boolean NOT NULL DEFAULT false;

-- Seed all trial platform_settings keys
INSERT INTO platform_settings (key, value) VALUES
  ('trial_enabled',                  'true'),
  ('trial_duration_days',            '30'),
  ('trial_allow_custom_lengths',     'true'),
  ('trial_allow_lifetime',           'true'),
  ('trial_default_plan_after_expiry','')
ON CONFLICT (key) DO NOTHING;

-- Replace register_new_tenant so it re-reads the updated default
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
BEGIN
  IF lower(trim(p_email)) = 'admin@cargolio.com' THEN
    RETURN jsonb_build_object('error',
      'This email belongs to the Platform Owner and cannot be used to create a company.');
  END IF;

  IF EXISTS (SELECT 1 FROM tenants WHERE slug = p_company_slug) THEN
    RETURN jsonb_build_object('error', 'Company URL already taken. Please choose another.');
  END IF;

  SELECT id INTO v_existing_profile FROM user_profiles WHERE id = p_admin_user_id;
  IF FOUND THEN
    RETURN jsonb_build_object('error', 'User already has a profile.');
  END IF;

  SELECT
    (COALESCE((SELECT value FROM platform_settings WHERE key = 'trial_enabled'), 'true') = 'true'),
    COALESCE((SELECT value::int FROM platform_settings WHERE key = 'trial_duration_days'), '30')::int
  INTO v_trial_enabled, v_trial_days;

  IF v_trial_enabled THEN
    v_trial_starts := now();
    v_trial_ends   := now() + (v_trial_days || ' days')::interval;
  END IF;

  INSERT INTO tenants (
    name, slug, email,
    subscription_status, subscription_tier,
    trial_starts_at, trial_ends_at
  )
  VALUES (
    p_company_name, p_company_slug, p_email,
    'trial', 'trial',
    v_trial_starts, v_trial_ends
  )
  RETURNING id INTO v_tenant_id;

  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name, email)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name, p_email);

  INSERT INTO app_settings (key, value, tenant_id)
  VALUES
    ('company_name',        p_company_name,     v_tenant_id),
    ('company_slug',        p_company_slug,     v_tenant_id),
    ('timezone',            'America/New_York',  v_tenant_id),
    ('date_format',         'MM/DD/YYYY',        v_tenant_id),
    ('currency',            'USD',               v_tenant_id),
    ('notifications_email', 'true',              v_tenant_id),
    ('notifications_sms',   'false',             v_tenant_id)
  ON CONFLICT DO NOTHING;

  PERFORM provision_new_tenant_defaults(v_tenant_id);

  RETURN jsonb_build_object(
    'tenant_id',    v_tenant_id,
    'role',         'admin',
    'trial_ends_at', v_trial_ends
  );
END;
$$;
