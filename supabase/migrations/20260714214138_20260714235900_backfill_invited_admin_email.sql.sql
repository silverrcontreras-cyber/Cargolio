/*
# Backfill invited_admin_email on all tenants

## Overview
Before the invitation system was introduced, tenants were created without
an `invited_admin_email` value. This migration backfills that column for all
existing tenants so the Super Admin Companies view can always show a Primary
Admin, even for companies created before the invitation flow existed.

## Backfill Logic (priority order)

1. If `invited_admin_email` is already set — leave it alone.
2. Otherwise, use the oldest `user_profiles` row where `role = 'admin'`
   and `tenant_id` matches — this is the original company admin.
3. Otherwise, fall back to `tenants.email` (the contact email stored when
   the company was created) — this is the best available signal for
   pre-invitation companies.

## Important Notes
- This is a data-only migration (UPDATE statements, no schema changes).
- All three cases are covered in a single pass using a CASE expression.
- Already-set values are never overwritten.
- Tenants with no user_profiles admin AND no contact email remain NULL —
  the UI shows "No Admin Assigned" for those.
*/

-- 1. Backfill from oldest admin user_profile where available
UPDATE tenants t
SET invited_admin_email = (
  SELECT up.email
  FROM user_profiles up
  WHERE up.tenant_id = t.id
    AND up.role = 'admin'
    AND up.email IS NOT NULL
    AND up.email <> ''
  ORDER BY up.created_at ASC
  LIMIT 1
)
WHERE t.invited_admin_email IS NULL
  AND EXISTS (
    SELECT 1 FROM user_profiles up
    WHERE up.tenant_id = t.id
      AND up.role = 'admin'
      AND up.email IS NOT NULL
      AND up.email <> ''
  );

-- 2. Fallback: use tenants.email for remaining tenants with no admin profile
UPDATE tenants
SET invited_admin_email = email
WHERE invited_admin_email IS NULL
  AND email IS NOT NULL
  AND email <> '';
