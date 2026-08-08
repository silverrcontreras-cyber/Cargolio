/*
# Fix vendor_profiles unique constraint for tenant-scoped vendor accounts

## Problem
The vendor-onboard edge function upserts into `vendor_profiles` with
`onConflict: 'tenant_id,email'`, but no `(tenant_id, email)` unique constraint
existed on the table. PostgreSQL throws "there is no unique or exclusion
constraint matching the ON CONFLICT specification" — this silently broke
vendor account creation.

## Changes
1. Adds a composite unique constraint `vendor_profiles_tenant_email_key`
   on `(tenant_id, email)` so the upsert conflict target resolves.
2. The original global `email UNIQUE` constraint is kept (it is more
   restrictive and does not conflict with the composite one).

## Security
No RLS changes — existing policies on `vendor_profiles` are unchanged.
*/

CREATE UNIQUE INDEX IF NOT EXISTS vendor_profiles_tenant_email_idx
  ON vendor_profiles (tenant_id, email);
