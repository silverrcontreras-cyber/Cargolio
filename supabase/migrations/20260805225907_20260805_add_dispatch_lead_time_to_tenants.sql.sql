/*
# Add Dispatch Lead Time Setting

## Summary
Adds a `dispatch_lead_time_minutes` column to the `tenants` table so each company
can configure how many minutes before a scheduled pickup the system should
automatically move a scheduled order to "Awaiting Acceptance" and notify the
assigned driver.

## Changes to `tenants`
- `dispatch_lead_time_minutes` (integer, default 30) — number of minutes before
  the scheduled pickup time at which the automatic dispatch kicks in.
  Typical values: 30, 60, 120. Companies can adjust this in Settings.

## Security
- No new tables. The new column inherits existing RLS on `tenants`.
- No new policies needed.
*/

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS dispatch_lead_time_minutes integer NOT NULL DEFAULT 30;
