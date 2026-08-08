/*
# Remove platform admin email from tenant data

## Overview
The previous backfill migration set `invited_admin_email = admin@cargolio.com`
on Westside Cargo LLC because its `tenants.email` was `admin@cargolio.com`
at the time. The cleanup migration later cleared `tenants.email` but the
`invited_admin_email` and `app_settings.admin_email` values were already
contaminated.

This migration:
1. Clears `invited_admin_email` on any tenant where it equals `admin@cargolio.com`.
2. Deletes the `app_settings` row for `admin_email` where value equals
   `admin@cargolio.com` (the column is NOT NULL, so we DELETE rather than
   set to NULL).

## Security
- No schema changes, data-only operations.
- Idempotent — safe to re-run.
*/

-- 1. Remove admin@cargolio.com from tenants.invited_admin_email
UPDATE tenants
SET invited_admin_email = NULL
WHERE invited_admin_email = 'admin@cargolio.com';

-- 2. Delete app_settings.admin_email rows that contain the platform admin email
DELETE FROM app_settings
WHERE key = 'admin_email'
  AND value = 'admin@cargolio.com';
