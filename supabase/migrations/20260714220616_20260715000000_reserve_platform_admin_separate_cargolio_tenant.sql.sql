/*
# Reserve admin@cargolio.com as Platform Super Admin — Separate Cargolio Tenant

## Overview

This migration enforces a clean separation between the SaaS platform operator
account and the Cargolio delivery business:

1. **admin@cargolio.com** is reserved EXCLUSIVELY as the Platform Super Admin.
   It must never belong to any tenant/company. It only accesses the Super Admin
   Portal and manages the SaaS platform.

2. **dispatch@cargolio.com** will be the Primary Company Admin of the "Cargolio"
   delivery business tenant — a normal company on the platform with its own
   users, dispatchers, drivers, vendors, customers, and data.

3. The Super Admin can open and manage the Cargolio company from the Platform
   without becoming its primary administrator (via the existing tenant workspace
   / impersonation features).

## Database Changes

### 1. Fix incorrect is_own_tenant on "Westside Cargo LLC"
The tenant `03359afb-...` was incorrectly marked `is_own_tenant = true` with
`email = admin@cargolio.com`. This is a regular customer tenant, not the
platform's own tenant. We set `is_own_tenant = false` and clear the email.

### 2. Remove the stale deleted Cargolio tenant
The old tenant (slug `cargolio`, lifecycle_status `deleted`) has zero child
data (no profiles, orders, customers). It is hard-deleted so the slug
`cargolio` is freed for the real Cargolio delivery business.

### 3. Create the real Cargolio delivery business tenant
Creates a new tenant with slug `cargolio`, `is_own_tenant = true`, and
`email = dispatch@cargolio.com` as the contact/admin email.

### 4. Harden admin@cargolio.com super_admin profile
Ensures the `user_profiles` row for `admin@cargolio.com` has `tenant_id = NULL`
and `role = 'super_admin'` (idempotent).

### 5. Add is_platform_admin_email() helper
A simple SQL helper that returns true for `admin@cargolio.com`. Used by the
updated `register_new_tenant` RPC to prevent this email from being used as a
tenant admin during self-registration.

### 6. Update register_new_tenant RPC
- Now blocks `admin@cargolio.com` via `is_platform_admin_email()`
- Now stores `email` and `invited_admin_email` on the new tenant row

## Important Notes
- dispatch@cargolio.com auth user + profile is NOT created here (cannot create
  auth.users from SQL). The Super Admin will invite them via the edge function.
- The migration is idempotent — safe to re-run.
- No user data is lost (the deleted Cargolio tenant had zero child rows).
*/

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. Fix incorrect is_own_tenant on Westside Cargo LLC
-- ═══════════════════════════════════════════════════════════════════════════
UPDATE tenants
SET is_own_tenant = false,
    email = NULLIF(email, 'admin@cargolio.com')
WHERE id = '03359afb-5883-42b1-8df2-03047ed2cb12'
  AND is_own_tenant = true;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. Remove the stale deleted Cargolio tenant (frees slug 'cargolio')
-- ═══════════════════════════════════════════════════════════════════════════
DELETE FROM tenants
WHERE slug = 'cargolio'
  AND lifecycle_status = 'deleted'
  AND NOT EXISTS (SELECT 1 FROM user_profiles WHERE tenant_id = tenants.id);

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. Create the real Cargolio delivery business tenant
-- ═══════════════════════════════════════════════════════════════════════════
INSERT INTO tenants (
  name, slug, is_own_tenant, email,
  subscription_status, subscription_tier,
  lifecycle_status,
  max_drivers, max_warehouses, max_dispatchers,
  country, company_version, api_enabled,
  invited_admin_email
) VALUES (
  'Cargolio',
  'cargolio',
  true,
  'dispatch@cargolio.com',
  'active',
  'enterprise',
  'active',
  9999, 9999, 9999,
  'US', '1.0.0', true,
  'dispatch@cargolio.com'
)
ON CONFLICT (slug) DO UPDATE SET
  is_own_tenant = EXCLUDED.is_own_tenant,
  email = EXCLUDED.email,
  invited_admin_email = EXCLUDED.invited_admin_email,
  subscription_tier = CASE
    WHEN tenants.subscription_tier = 'trial' THEN 'enterprise'
    ELSE tenants.subscription_tier
  END,
  subscription_status = CASE
    WHEN tenants.subscription_status = 'trial' THEN 'active'
    ELSE tenants.subscription_status
  END;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. Harden admin@cargolio.com super_admin profile (idempotent)
-- ═══════════════════════════════════════════════════════════════════════════
UPDATE user_profiles
SET tenant_id = NULL,
    role = 'super_admin',
    is_active = true
WHERE email = 'admin@cargolio.com';

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. is_platform_admin_email() helper
-- ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION is_platform_admin_email(p_email text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(trim(p_email)) = 'admin@cargolio.com'
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. Update register_new_tenant to block platform-reserved emails
-- ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION register_new_tenant(
  p_company_name text,
  p_company_slug text,
  p_admin_user_id uuid,
  p_first_name text DEFAULT '',
  p_last_name text DEFAULT '',
  p_email text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant_id   uuid;
  v_trial_days  int;
  v_trial_start timestamptz;
  v_trial_end   timestamptz;
BEGIN
  -- Block platform-reserved email from being used as a tenant admin
  IF is_platform_admin_email(p_email) THEN
    RETURN jsonb_build_object('error', 'This email is reserved for the platform super admin and cannot be used to register a company');
  END IF;

  -- Slug uniqueness check
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = p_company_slug) THEN
    RETURN jsonb_build_object('error', 'A company with this URL slug already exists');
  END IF;

  -- Existing profile check
  IF EXISTS (SELECT 1 FROM user_profiles WHERE id = p_admin_user_id) THEN
    RETURN jsonb_build_object('error', 'User profile already exists');
  END IF;

  -- Read trial configuration
  SELECT COALESCE(
    (SELECT (value::jsonb->>'value')::int FROM platform_settings WHERE key = 'trial_duration_days'),
    30
  ) INTO v_trial_days;

  v_trial_start := now();
  v_trial_end   := v_trial_start + (v_trial_days || ' days')::interval;

  -- Create tenant
  INSERT INTO tenants (
    name, slug, subscription_status, subscription_tier,
    trial_starts_at, trial_ends_at, trial_lifetime_access,
    max_drivers, max_warehouses, max_dispatchers,
    country, company_version, api_enabled,
    email, invited_admin_email
  ) VALUES (
    p_company_name, p_company_slug, 'trial', 'trial',
    v_trial_start, v_trial_end, false,
    10, 3, 5,
    'US', '1.0.0', true,
    p_email, p_email
  )
  RETURNING id INTO v_tenant_id;

  -- Create admin profile
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name, email, is_active)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name, p_email, true);

  -- Seed app_settings
  INSERT INTO app_settings (tenant_id, company_name, company_slug, timezone, date_format, currency, notification_email_on_new_order, notification_sms_on_new_order)
  VALUES (v_tenant_id, p_company_name, p_company_slug, 'America/New_York', 'MM/DD/YYYY', 'USD', true, false);

  -- Provision operational defaults
  PERFORM provision_new_tenant_defaults(v_tenant_id);

  RETURN jsonb_build_object('tenant_id', v_tenant_id, 'role', 'admin', 'trial_ends_at', v_trial_end);
END;
$$;
