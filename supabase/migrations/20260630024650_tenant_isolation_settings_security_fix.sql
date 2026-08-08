/*
# Tenant Isolation: Settings & Integrations Security Fix

## Overview
Fixes critical data isolation bugs that allowed cross-tenant data access in the
app_settings and integrations tables. After the multi-tenant migration, old permissive
anon policies were never removed, completely defeating RLS tenant isolation for all users.

## Problems Fixed

### 1. Old Anon RLS Policies Bypassed Tenant Isolation
The original settings migration created policies named `anon_*` with `TO anon, authenticated
USING (true)`. Because Supabase RLS is permissive (OR-logic), these allowed any authenticated
user to read and write ANY tenant's app_settings and integrations rows, ignoring the
tenant-scoped policies added in the multi-tenant migration. These are now dropped.

### 2. New Tenants Have No Integration Rows
When a new tenant registers, the `integrations` table has no rows for them, so the
Settings > Integrations section shows empty. A new `provision_new_tenant_defaults`
function seeds all 9 supported provider rows per tenant.

### 3. register_new_tenant Did Not Provision Defaults
The registration stored procedure now calls `provision_new_tenant_defaults` after
creating the tenant, so new tenants immediately have their integration cards available.

## Security Changes
- DROPPED: anon_select_app_settings, anon_insert_app_settings,
  anon_update_app_settings, anon_delete_app_settings
- DROPPED: anon_select_integrations, anon_insert_integrations,
  anon_update_integrations, anon_delete_integrations
- All access is now strictly scoped to the authenticated user's tenant via the
  existing as_* and int_* policies from the multi-tenant migration.

## New Functions
- `provision_new_tenant_defaults(p_tenant_id uuid)`: SECURITY DEFINER — seeds 9
  integration provider rows for a tenant. Safe to call multiple times (ON CONFLICT DO NOTHING).

## Data Backfill
- Existing tenants with no integration rows are provisioned automatically.
*/

-- 1. Drop old anon policies that bypass tenant isolation on app_settings
DROP POLICY IF EXISTS "anon_select_app_settings" ON app_settings;
DROP POLICY IF EXISTS "anon_insert_app_settings" ON app_settings;
DROP POLICY IF EXISTS "anon_update_app_settings" ON app_settings;
DROP POLICY IF EXISTS "anon_delete_app_settings" ON app_settings;

-- 2. Drop old anon policies that bypass tenant isolation on integrations
DROP POLICY IF EXISTS "anon_select_integrations" ON integrations;
DROP POLICY IF EXISTS "anon_insert_integrations" ON integrations;
DROP POLICY IF EXISTS "anon_update_integrations" ON integrations;
DROP POLICY IF EXISTS "anon_delete_integrations" ON integrations;

-- 3. Function to seed integration provider rows for a new tenant (idempotent)
CREATE OR REPLACE FUNCTION provision_new_tenant_defaults(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO integrations (tenant_id, provider_slug, provider_name) VALUES
    (p_tenant_id, 'uber_direct',    'Uber Direct'),
    (p_tenant_id, 'uber_eats',      'Uber Eats'),
    (p_tenant_id, 'doordash_drive', 'DoorDash Drive'),
    (p_tenant_id, 'grubhub',        'Grubhub'),
    (p_tenant_id, 'postmates',      'Postmates'),
    (p_tenant_id, 'ontime360',      'OnTime 360'),
    (p_tenant_id, 'roadie',         'Roadie'),
    (p_tenant_id, 'shipday',        'Shipday'),
    (p_tenant_id, 'circuit',        'Circuit for Teams')
  ON CONFLICT (tenant_id, provider_slug) DO NOTHING;
END;
$$;

-- 4. Update register_new_tenant to provision integration defaults for new tenants
CREATE OR REPLACE FUNCTION register_new_tenant(
  p_company_name text,
  p_company_slug text,
  p_admin_user_id uuid,
  p_first_name text DEFAULT '',
  p_last_name text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_id uuid;
  v_existing_profile uuid;
BEGIN
  -- Check slug availability
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = p_company_slug) THEN
    RETURN jsonb_build_object('error', 'Company URL already taken. Please choose another.');
  END IF;

  -- Check user doesn't already have a profile
  SELECT id INTO v_existing_profile FROM user_profiles WHERE id = p_admin_user_id;
  IF FOUND THEN
    RETURN jsonb_build_object('error', 'User already has a profile.');
  END IF;

  -- Create tenant
  INSERT INTO tenants (name, slug)
  VALUES (p_company_name, p_company_slug)
  RETURNING id INTO v_tenant_id;

  -- Create admin profile
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name);

  -- Provision default integration rows (blank credentials, all disconnected)
  PERFORM provision_new_tenant_defaults(v_tenant_id);

  RETURN jsonb_build_object('tenant_id', v_tenant_id, 'role', 'admin');
END;
$$;

-- 5. Backfill: provision integrations for existing tenants that have none
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT id FROM tenants
    WHERE NOT EXISTS (
      SELECT 1 FROM integrations WHERE integrations.tenant_id = tenants.id
    )
  LOOP
    PERFORM provision_new_tenant_defaults(r.id);
  END LOOP;
END;
$$;
