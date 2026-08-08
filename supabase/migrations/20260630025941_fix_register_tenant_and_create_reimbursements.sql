/*
# Fix register_new_tenant + Create reimbursements table

## Changes

### 1. register_new_tenant (restored full implementation)
The tenant_isolation_settings_security_fix migration from today inadvertently replaced
the most recent version of register_new_tenant (which had p_email, trial logic, and
app_settings seeding) with an older, simpler version. This restores the complete
implementation AND adds the provision_new_tenant_defaults call.

Full implementation includes:
- p_email parameter (needed by Register.tsx to associate email with tenant)
- Platform-owner email guard (blocks admin@cargolio.com)
- Slug availability check
- Duplicate profile check
- Trial dates computed from platform_settings
- tenant INSERT with email + trial dates
- user_profiles INSERT with email column
- app_settings seed rows for the new tenant
- provision_new_tenant_defaults call (seeds 9 integration provider rows)

### 2. reimbursements table (new)
The Reimbursements page (src/pages/Reimbursements.tsx) queries
FROM('reimbursements') but the table did not exist in the database.
This caused a PostgreSQL 42P01 error on every page load, visible in the console.

Columns:
- id (uuid, pk)
- driver_name (text) — name of the driver submitting the claim
- category ('gas' | 'tolls' | 'parking' | 'vehicle_rental' | 'maintenance' | 'other')
- description (text)
- amount (numeric 10,2)
- submitted_at (timestamptz, default now())
- status ('pending' | 'approved' | 'rejected', default 'pending')
- receipt_url (text, nullable — for receipt file uploads)
- notes (text) — internal reviewer notes
- tenant_id (uuid, FK to tenants, auto-filled from current_tenant_id())
- created_at, updated_at (timestamptz)

Security:
- RLS enabled, all 4 CRUD policies scoped to tenant
- super_admin can read all rows across tenants
*/

-- ── 1. Restore register_new_tenant with complete implementation ───────────────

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

  -- Check user doesn''t already have a profile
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

  -- Create admin user profile (include email)
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name, email)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name, p_email);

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

-- ── 2. Create reimbursements table ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS reimbursements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_name  text NOT NULL DEFAULT '',
  category     text NOT NULL DEFAULT 'other'
    CHECK (category IN ('gas','tolls','parking','vehicle_rental','maintenance','other')),
  description  text NOT NULL DEFAULT '',
  amount       numeric(10,2) NOT NULL DEFAULT 0,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  status       text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  receipt_url  text,
  notes        text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  tenant_id    uuid NOT NULL DEFAULT current_tenant_id()
    REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS reimbursements_tenant_idx  ON reimbursements(tenant_id);
CREATE INDEX IF NOT EXISTS reimbursements_status_idx  ON reimbursements(tenant_id, status);
CREATE INDEX IF NOT EXISTS reimbursements_date_idx    ON reimbursements(tenant_id, submitted_at DESC);

ALTER TABLE reimbursements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_reimbursements" ON reimbursements;
CREATE POLICY "select_reimbursements" ON reimbursements FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_reimbursements" ON reimbursements;
CREATE POLICY "insert_reimbursements" ON reimbursements FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_reimbursements" ON reimbursements;
CREATE POLICY "update_reimbursements" ON reimbursements FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_reimbursements" ON reimbursements;
CREATE POLICY "delete_reimbursements" ON reimbursements FOR DELETE
  TO authenticated
  USING (tenant_id = current_tenant_id());
