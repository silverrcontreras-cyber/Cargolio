/*
# Add owner name columns to tenants table

1. Purpose
   The Super Admin "Edit Company" modal now lets the platform owner edit the
   company's owner first name and last name directly on the tenant record.
   Previously the owner name was only derivable by joining to user_profiles,
   which is unreliable when no admin user exists yet (e.g. invited companies).

2. New Columns
   - `owner_first_name` (text, nullable) — owner's first name
   - `owner_last_name`  (text, nullable) — owner's last name

3. Backfill
   For tenants that have at least one admin / super_admin user profile, the
   owner name columns are populated from that profile so existing companies
   show a pre-filled value in the edit dialog.

4. Security
   No RLS policy changes — the tenants table already has RLS enabled with
   appropriate policies. The new columns inherit the existing tenant-level
   access controls.
*/

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS owner_first_name text,
  ADD COLUMN IF NOT EXISTS owner_last_name text;

-- Backfill from the first admin-level user profile for each tenant
UPDATE tenants t
SET
  owner_first_name = sub.first_name,
  owner_last_name  = sub.last_name
FROM (
  SELECT DISTINCT ON (tenant_id)
    tenant_id,
    first_name,
    last_name
  FROM user_profiles
  WHERE role IN ('admin', 'super_admin')
    AND tenant_id IS NOT NULL
  ORDER BY tenant_id, created_at
) sub
WHERE t.id = sub.tenant_id
  AND t.owner_first_name IS NULL;
