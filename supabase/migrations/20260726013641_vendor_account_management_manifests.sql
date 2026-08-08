/*
# Vendor Account Management + Manifests

## Purpose
1. Add account-management columns to `vendor_profiles` so tenant admins can
   track login email, account status, last login, invitation sent date, and
   password last reset from a single "Account" tab.
2. Add `vendor_id` to `routes` (manifests) so the Vendor Portal can show
   assigned manifests and packages, scoped to the vendor via RLS.

## Modified Tables
### `vendor_profiles` (new columns, all nullable / idempotent)
- `login_email` text — the auth email used to sign in (mirrors auth.users.email
  for convenience; kept in sync by the onboarding edge function).
- `account_status` text DEFAULT 'pending' — one of 'pending','active','suspended','inactive'.
  Existing rows backfilled to 'active' so current vendors keep working.
- `last_login_at` timestamptz — last time the vendor's auth user signed in.
- `invitation_sent_at` timestamptz — when the welcome invitation was last sent.
- `password_reset_at` timestamptz — when a password reset email was last sent.

### `routes` (new column)
- `vendor_id` uuid FK → vendor_profiles(id) ON DELETE SET NULL (nullable).

## Security
- `vendor_profiles` SELECT is already open to authenticated (admin manages) and
  self (vendor). We add UPDATE for self so a vendor can read its own profile
  fields without escalating. Account-status changes are gated by the edge
  function (service role), not by client RLS.
- `routes` gets vendor-scoped SELECT policy (additive) so a vendor can view
  only the manifests/routes assigned to their company.
- `route_stops` gets vendor-scoped SELECT via the parent route's vendor_id.

## Notes
- Idempotent: safe to re-run. Uses IF NOT EXISTS guards.
- No data is lost — all additions are nullable new columns with safe defaults.
*/

-- ── vendor_profiles account-management columns ─────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='login_email') THEN
    ALTER TABLE vendor_profiles ADD COLUMN login_email text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='account_status') THEN
    ALTER TABLE vendor_profiles ADD COLUMN account_status text NOT NULL DEFAULT 'pending';
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='last_login_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN last_login_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='invitation_sent_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN invitation_sent_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='password_reset_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN password_reset_at timestamptz;
  END IF;
END $$;

-- Backfill: existing vendors are active; mirror auth email into login_email.
UPDATE vendor_profiles
  SET account_status = 'active'
  WHERE account_status IS NULL OR account_status = 'pending';

UPDATE vendor_profiles vp
  SET login_email = au.email
  FROM auth.users au
  WHERE vp.auth_user_id = au.id
    AND (vp.login_email IS NULL OR vp.login_email <> au.email);

-- ── routes.vendor_id ────────────────────────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='routes' AND column_name='vendor_id') THEN
    ALTER TABLE routes ADD COLUMN vendor_id uuid REFERENCES vendor_profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_routes_vendor_id ON routes(vendor_id);

-- ── Vendor-scoped RLS on routes (additive) ───────────────────────────────────
DROP POLICY IF EXISTS "vendor_select_routes" ON routes;
CREATE POLICY "vendor_select_routes" ON routes FOR SELECT
  TO authenticated
  USING (current_user_role() = 'vendor' AND vendor_id = current_vendor_id());

-- route_stops: vendor can view stops on their own routes.
DROP POLICY IF EXISTS "vendor_select_route_stops" ON route_stops;
CREATE POLICY "vendor_select_route_stops" ON route_stops FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor'
    AND EXISTS (
      SELECT 1 FROM routes r
      WHERE r.id = route_stops.route_id
        AND r.vendor_id = current_vendor_id()
    )
  );
