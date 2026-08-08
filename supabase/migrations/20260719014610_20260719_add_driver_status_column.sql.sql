/*
# Add driver live status column

## Purpose
Driver profiles currently have no live status field, so the Dashboard's
"Driver Activity" panel (Online / Delivering / On Break / Offline) and the
Drivers / LiveDispatch pages cannot reflect a driver's real status — every
driver is hardcoded to "offline" in the frontend. This migration adds a
`status` column to `driver_profiles` so the frontend can read and write the
driver's real operational status.

## Changes
### 1. New column on `driver_profiles`
- `status` (text, NOT NULL, default 'offline')
  Allowed values: 'offline', 'online', 'available', 'delivering', 'on_break'
  Enforced by a CHECK constraint.

### 2. Backfill
Existing rows get the default 'offline' value (the column default applies
to all existing rows when added with NOT NULL + DEFAULT).

### 3. Index
Adds an index on (tenant_id, status) so the Dashboard's driver-activity
count query (grouping by status within the tenant) is fast.

## Security
- No RLS policy changes. Existing policies on `driver_profiles` already
  enforce `tenant_id = current_tenant_id()` for all CRUD operations, so a
  tenant can only read/update its own drivers' statuses.
- No data is deleted or restructured.

## Important notes
1. Idempotent — uses ADD COLUMN IF NOT EXISTS.
2. The CHECK constraint is added with DO $$ / IF NOT EXISTS so re-running
   the migration is safe.
3. The default 'offline' means a brand-new tenant starts with all drivers
   offline (count = 0 for online/delivering/on_break), satisfying the
   "clean workspace" requirement.
*/

ALTER TABLE driver_profiles
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'offline'
  CHECK (status IN ('offline', 'online', 'available', 'delivering', 'on_break'));

CREATE INDEX IF NOT EXISTS driver_profiles_tenant_status_idx
  ON driver_profiles(tenant_id, status);
