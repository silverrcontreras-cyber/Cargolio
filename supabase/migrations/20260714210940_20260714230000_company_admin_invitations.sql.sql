/*
# Company Admin Invitation System

## Overview
This migration adds support for a "Pending Activation" lifecycle state for
companies and tracks invitation metadata so Super Admins can create a company
and invite its first admin user. The admin receives an email with a secure
activation link to set their own password. No passwords are emailed.

## Changes to `tenants` table

1. `lifecycle_status` CHECK constraint updated to include 'pending_activation'
   - New allowed values: 'active', 'trial', 'suspended', 'archived', 'deleted',
     'pending_activation'
   - Companies in 'pending_activation' cannot be logged into until the invited
     admin accepts the invitation (at which point Super Admin or the system
     flips the status to 'active' or 'trial').

2. `invitation_sent_at` (timestamptz, nullable)
   - Timestamp of the last invitation email sent to the company admin.

3. `invitation_accepted_at` (timestamptz, nullable)
   - Timestamp when the admin first set their password / accepted the invite.

4. `invited_admin_email` (text, nullable)
   - The email address of the first admin user invited to activate the company.

## Changes to `check_tenant_login_allowed` function
- Now also blocks login for 'pending_activation' status with a clear message
  directing the user to check their email for the activation link.

## Security
- No RLS changes — tenant-level access is already controlled by existing
  policies. The new columns are informational metadata managed by Super Admins
  and edge functions using the service role key.

## Important Notes
1. The CHECK constraint is dropped and recreated to add the new value. This is
   safe because existing rows will still satisfy the new constraint.
2. The `check_tenant_login_allowed` function is replaced with an updated
   version that handles the new status.
3. This migration is idempotent — column additions use IF NOT EXISTS, the
   constraint is dropped before re-creating, and the function uses CREATE OR
   REPLACE.
*/

-- =============================================================
-- 1. Add 'pending_activation' to lifecycle_status CHECK constraint
-- =============================================================

ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_lifecycle_status_check;

ALTER TABLE tenants ADD CONSTRAINT tenants_lifecycle_status_check
  CHECK (lifecycle_status IN ('active', 'trial', 'suspended', 'archived', 'deleted', 'pending_activation'));

-- =============================================================
-- 2. Add invitation tracking columns
-- =============================================================

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'invitation_sent_at') THEN
    ALTER TABLE tenants ADD COLUMN invitation_sent_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'invitation_accepted_at') THEN
    ALTER TABLE tenants ADD COLUMN invitation_accepted_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'tenants' AND column_name = 'invited_admin_email') THEN
    ALTER TABLE tenants ADD COLUMN invited_admin_email text;
  END IF;
END $$;

-- =============================================================
-- 3. Update check_tenant_login_allowed to handle pending_activation
-- =============================================================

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
      WHEN lifecycle_status = 'pending_activation' THEN false
      ELSE true
    END,
    'reason', CASE
      WHEN NOT EXISTS (SELECT 1 FROM tenants WHERE id = tenant_uuid) THEN 'Company not found'
      WHEN lifecycle_status = 'suspended' THEN 'Your company account has been suspended. Please contact your account administrator.'
      WHEN lifecycle_status = 'archived' THEN 'Your company account has been archived. Please contact support.'
      WHEN lifecycle_status = 'deleted' THEN 'Your company account has been deleted. Please contact support.'
      WHEN lifecycle_status = 'pending_activation' THEN 'Your company is pending activation. Please check your email for the activation link to set up your password.'
      ELSE null
    END
  )
  FROM tenants WHERE id = tenant_uuid;
$$;

-- =============================================================
-- 4. Indexes
-- =============================================================

CREATE INDEX IF NOT EXISTS idx_tenants_invited_admin_email ON tenants(invited_admin_email) WHERE invited_admin_email IS NOT NULL;