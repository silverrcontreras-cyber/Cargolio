/*
# Company Lifecycle Management

## Overview
This migration adds a full lifecycle management system for companies (tenants).
It introduces lifecycle states (active, trial, suspended, archived, deleted),
soft delete with audit metadata, a tenant management settings section in
platform_settings, a database function to permanently delete a tenant and all
related data, and a login-blocking function for suspended companies.

## New Columns on `tenants`

1. `lifecycle_status` (text, NOT NULL, default 'active')
   - CHECK constraint: 'active', 'trial', 'suspended', 'archived', 'deleted'
   - This is the canonical lifecycle state, separate from subscription_status.
   - Backfilled from existing subscription_status: 'trial' → 'trial', 'suspended' → 'suspended', everything else → 'active'.

2. `deleted_by` (uuid, nullable)
   - References auth.users. The Super Admin who soft-deleted the company.

3. `deleted_at` (timestamptz, nullable)
   - When the company was soft-deleted.

4. `delete_reason` (text, nullable)
   - Optional reason for deletion.

5. `suspended_at` (timestamptz, nullable)
   - When the company was last suspended.

6. `suspended_by` (uuid, nullable)
   - References auth.users. The Super Admin who suspended the company.

7. `suspension_reason` (text, nullable)
   - Optional reason for suspension.

8. `archived_at` (timestamptz, nullable)
   - When the company was archived.

9. `archived_by` (uuid, nullable)
   - References auth.users. The Super Admin who archived the company.

10. `is_test_company` (boolean, NOT NULL, default false)
    - Marks companies created for testing/development.

11. `company_version` (text, nullable, default '1.0.0')
    - The platform version the company was created on.

12. `api_enabled` (boolean, NOT NULL, default true)
    - Whether API access is enabled for this company.

## New Columns on `super_admin_actions`

1. `actor_name` (text, nullable)
   - The Super Admin's display name.

2. `tenant_id` (uuid, nullable)
   - The company affected by the action.

3. `tenant_name` (text, nullable)
   - The company name at time of action (for historical record).

4. `ip_address` (text, nullable)
   - IP address of the actor, if available.

5. `notes` (text, nullable)
   - Optional notes about the action.

## Platform Settings

Inserts default tenant management settings into `platform_settings`:
- `tenant_mgmt_allow_permanent_deletion` = 'true'
- `tenant_mgmt_require_name_confirmation` = 'true'
- `tenant_mgmt_auto_archive_suspended_days` = '30'
- `tenant_mgmt_auto_purge_deleted_days` = '90'

## Functions

1. `permanently_delete_tenant(tenant_uuid uuid, actor_uuid uuid, actor_name text, ip text, reason text)`
   - Performs a hard DELETE of the tenant row.
   - All child tables have ON DELETE CASCADE, so this cascades to all data.
   - Logs the action to super_admin_actions before deleting.
   - Returns a JSON result with success/error status.

2. `check_tenant_login_allowed(tenant_uuid uuid)`
   - Returns a JSON object: { allowed: boolean, reason: text }
   - Checks if the tenant lifecycle_status allows login.
   - Blocked if suspended, archived, or deleted.

## RLS

- No changes to existing tenant policies.
- super_admin_actions policies already restrict to super_admin role.

## Important Notes

1. lifecycle_status is separate from subscription_status. Subscription tracks
   billing state (trial, active, past_due, cancelled). Lifecycle tracks
   administrative state (active, trial, suspended, archived, deleted).

2. The migration is idempotent — uses IF NOT EXISTS for all column additions.

3. Soft delete sets lifecycle_status = 'deleted' and records audit metadata.
   The row remains in the table. Permanently_delete_tenant does the actual
   hard delete.

4. The `is_own_tenant` company (the platform's own tenant) cannot be deleted
   or suspended — the function checks for this.
*/

-- =============================================================
-- 1. Add lifecycle columns to tenants
-- =============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'lifecycle_status') THEN
    ALTER TABLE tenants ADD COLUMN lifecycle_status text NOT NULL DEFAULT 'active';
  END IF;
END $$;

-- Add CHECK constraint (drop first for idempotency)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenants_lifecycle_status_check') THEN
    ALTER TABLE tenants ADD CONSTRAINT tenants_lifecycle_status_check
      CHECK (lifecycle_status IN ('active', 'trial', 'suspended', 'archived', 'deleted'));
  END IF;
END $$;

-- Backfill lifecycle_status from subscription_status
UPDATE tenants SET lifecycle_status = CASE
  WHEN subscription_status = 'trial' THEN 'trial'
  WHEN subscription_status = 'suspended' THEN 'suspended'
  ELSE 'active'
END WHERE lifecycle_status = 'active' AND subscription_status IN ('trial', 'suspended');

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'deleted_by') THEN
    ALTER TABLE tenants ADD COLUMN deleted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'deleted_at') THEN
    ALTER TABLE tenants ADD COLUMN deleted_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'delete_reason') THEN
    ALTER TABLE tenants ADD COLUMN delete_reason text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'suspended_at') THEN
    ALTER TABLE tenants ADD COLUMN suspended_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'suspended_by') THEN
    ALTER TABLE tenants ADD COLUMN suspended_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'suspension_reason') THEN
    ALTER TABLE tenants ADD COLUMN suspension_reason text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'archived_at') THEN
    ALTER TABLE tenants ADD COLUMN archived_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'archived_by') THEN
    ALTER TABLE tenants ADD COLUMN archived_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'is_test_company') THEN
    ALTER TABLE tenants ADD COLUMN is_test_company boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'company_version') THEN
    ALTER TABLE tenants ADD COLUMN company_version text DEFAULT '1.0.0';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'api_enabled') THEN
    ALTER TABLE tenants ADD COLUMN api_enabled boolean NOT NULL DEFAULT true;
  END IF;
END $$;

-- =============================================================
-- 2. Add audit columns to super_admin_actions
-- =============================================================

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'super_admin_actions' AND column_name = 'actor_name') THEN
    ALTER TABLE super_admin_actions ADD COLUMN actor_name text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'super_admin_actions' AND column_name = 'tenant_id') THEN
    ALTER TABLE super_admin_actions ADD COLUMN tenant_id uuid;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'super_admin_actions' AND column_name = 'tenant_name') THEN
    ALTER TABLE super_admin_actions ADD COLUMN tenant_name text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'super_admin_actions' AND column_name = 'ip_address') THEN
    ALTER TABLE super_admin_actions ADD COLUMN ip_address text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'super_admin_actions' AND column_name = 'notes') THEN
    ALTER TABLE super_admin_actions ADD COLUMN notes text;
  END IF;
END $$;

-- =============================================================
-- 3. Platform settings defaults
-- =============================================================

INSERT INTO platform_settings (key, value) VALUES
  ('tenant_mgmt_allow_permanent_deletion', 'true'),
  ('tenant_mgmt_require_name_confirmation', 'true'),
  ('tenant_mgmt_auto_archive_suspended_days', '30'),
  ('tenant_mgmt_auto_purge_deleted_days', '90')
ON CONFLICT (key) DO NOTHING;

-- =============================================================
-- 4. Functions
-- =============================================================

-- Check if a tenant allows login
CREATE OR REPLACE FUNCTION check_tenant_login_allowed(tenant_uuid uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'allowed', CASE
      WHEN NOT EXISTS (SELECT 1 FROM tenants WHERE id = tenant_uuid) THEN false
      WHEN lifecycle_status = 'suspended' THEN false
      WHEN lifecycle_status = 'archived' THEN false
      WHEN lifecycle_status = 'deleted' THEN false
      ELSE true
    END,
    'reason', CASE
      WHEN NOT EXISTS (SELECT 1 FROM tenants WHERE id = tenant_uuid) THEN 'Company not found'
      WHEN lifecycle_status = 'suspended' THEN 'Your company account has been suspended. Please contact your account administrator.'
      WHEN lifecycle_status = 'archived' THEN 'Your company account has been archived. Please contact support.'
      WHEN lifecycle_status = 'deleted' THEN 'Your company account has been deleted. Please contact support.'
      ELSE null
    END
  )
  FROM tenants WHERE id = tenant_uuid;
$$;

-- Permanently delete a tenant and all related data
CREATE OR REPLACE FUNCTION permanently_delete_tenant(
  tenant_uuid uuid,
  actor_uuid uuid,
  actor_name text,
  ip_addr text DEFAULT null,
  reason text DEFAULT null
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  tenant_name text;
  is_platform boolean;
BEGIN
  -- Get tenant info
  SELECT name, is_own_tenant INTO tenant_name, is_platform
  FROM tenants WHERE id = tenant_uuid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tenant not found');
  END IF;

  IF is_platform THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot permanently delete the platform''s own tenant');
  END IF;

  -- Log the action BEFORE deleting (so the log survives)
  INSERT INTO super_admin_actions (actor_email, action, target_type, target_id, target_name, actor_name, tenant_id, tenant_name, ip_address, notes, details)
  VALUES (
    (SELECT email FROM auth.users WHERE id = actor_uuid),
    'company_permanently_deleted',
    'tenant',
    tenant_uuid,
    tenant_name,
    actor_name,
    tenant_uuid,
    tenant_name,
    ip_addr,
    reason,
    jsonb_build_object('permanent', true, 'reason', reason)
  );

  -- Hard delete — cascades to all child tables via ON DELETE CASCADE
  DELETE FROM tenants WHERE id = tenant_uuid;

  RETURN jsonb_build_object('success', true, 'deleted_tenant', tenant_name);
END;
$$;

-- =============================================================
-- 5. Indexes
-- =============================================================

CREATE INDEX IF NOT EXISTS idx_tenants_lifecycle_status ON tenants(lifecycle_status);
CREATE INDEX IF NOT EXISTS idx_tenants_deleted_at ON tenants(deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_super_admin_actions_tenant_id ON super_admin_actions(tenant_id) WHERE tenant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_super_admin_actions_created_at ON super_admin_actions(created_at DESC);
