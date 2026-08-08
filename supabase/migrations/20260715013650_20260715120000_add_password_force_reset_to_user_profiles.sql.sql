/*
# Add password_force_reset column to user_profiles

1. New Columns
- `user_profiles.password_force_reset` (boolean, default false)
  When a Super Admin generates a temporary password for a tenant admin,
  this flag is set to true. On the user's next successful login, the
  frontend detects the flag and forces a password-change screen before
  granting access to any portal. After a successful password change,
  the flag is cleared back to false.

2. Security
- No RLS policy changes — the column is accessed through existing
  user_profiles RLS policies (authenticated users can read/update
  their own profile; super_admin can read/update any profile).
- The flag is only ever set server-side (via the service-role key
  inside the edge function) or by the user themselves when changing
  their password, never directly by the frontend.

3. Notes
- Idempotent: uses IF NOT EXISTS guard so re-running is safe.
*/
ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS password_force_reset boolean NOT NULL DEFAULT false;
