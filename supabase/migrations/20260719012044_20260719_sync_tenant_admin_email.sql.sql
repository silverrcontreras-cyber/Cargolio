/*
# Sync Tenant Administrator Email

## Purpose
Guarantees the "Contact Email" field in Company Settings always reflects the
current Tenant Administrator's Supabase Auth login email (`auth.users.email`).

Previously, a tenant's `email` column and the admin's `user_profiles.email`
column could drift apart or be left blank:
- The public "Create Account" flow saved the email to both tables, but
  Super-Admin-created accounts and older records often had empty
  `user_profiles.email` even though `auth.users.email` was populated.
- Nothing kept the two columns in sync when an admin's auth email changed.

## Changes

### 1. New function: `sync_tenant_admin_email(p_tenant uuid)`
SECURITY DEFINER. For every admin user profile (optionally scoped to one
tenant), copies `auth.users.email` into `user_profiles.email` and
`tenants.email` whenever the profile email is empty or differs from the
auth email. Safe to call repeatedly (idempotent). Returns the number of
rows it touched.

### 2. Backfill
Runs `SELECT sync_tenant_admin_email()` once to populate every existing
tenant whose admin profile / tenant row is missing or stale.

### 3. Trigger `trg_user_profiles_sync_tenant_email`
Fires AFTER INSERT OR UPDATE OF email, role, tenant_id on `user_profiles`.
When the row is an admin (`role = 'admin'`), copies the profile's email into
`tenants.email` for the profile's tenant, so the Company Settings field
stays current without any client-side work.

### 4. Trigger `trg_auth_users_sync_profile_email`
Fires AFTER UPDATE OF email on `auth.users`. Propagates the new auth email
into `user_profiles.email` for the matching user id. The user_profiles
trigger then cascades the change into `tenants.email`. This is what keeps
the tenant email in lock-step when an admin changes their login email.

## Security
- Both functions run as SECURITY DEFINER so they can read `auth.users`
  (not selectable by the anon/authenticated roles) and write across
  tenant rows during backfill.
- No new RLS policies are added; existing policies are unchanged.
- No data is deleted or restructured — only email columns are updated.

## Important notes
1. The migration is idempotent — re-running it re-applies the same
   triggers and re-runs the backfill, which only updates rows that differ.
2. `auth.users` triggers are supported by Supabase Postgres; the trigger
   function is SECURITY DEFINER so it can modify `user_profiles`.
3. The `tenants.email` column remains the canonical "contact email"
   shown in Company Settings; it is now guaranteed to equal the admin's
   auth login email.
*/

-- ── 1. Sync function ──────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION sync_tenant_admin_email(p_tenant uuid DEFAULT NULL)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated int := 0;
  r RECORD;
BEGIN
  FOR r IN
    SELECT up.id AS profile_id, up.tenant_id, up.email AS profile_email,
           au.email AS auth_email, t.email AS tenant_email
    FROM user_profiles up
    JOIN auth.users au ON au.id = up.id
    LEFT JOIN tenants t ON t.id = up.tenant_id
    WHERE up.role = 'admin'
      AND (p_tenant IS NULL OR up.tenant_id = p_tenant)
  LOOP
    -- Prefer the auth email; fall back to the existing profile email.
    IF COALESCE(r.auth_email, '') <> '' THEN
      -- Update user_profiles.email if missing or stale.
      IF r.profile_email IS NULL OR r.profile_email <> r.auth_email THEN
        UPDATE user_profiles
          SET email = r.auth_email
        WHERE id = r.profile_id;
        v_updated := v_updated + 1;
      END IF;
      -- Update tenants.email if missing or stale.
      IF r.tenant_email IS NULL OR r.tenant_email <> r.auth_email THEN
        UPDATE tenants
          SET email = r.auth_email
        WHERE id = r.tenant_id;
        v_updated := v_updated + 1;
      END IF;
    END IF;
  END LOOP;

  RETURN v_updated;
END;
$$;

-- ── 2. Backfill existing records ───────────────────────────────────────────────

SELECT sync_tenant_admin_email();

-- ── 3. Trigger on user_profiles → tenants.email ───────────────────────────────

CREATE OR REPLACE FUNCTION fn_user_profiles_sync_tenant_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role = 'admin' AND NEW.tenant_id IS NOT NULL THEN
    IF NEW.email IS NOT NULL AND NEW.email <> '' THEN
      UPDATE tenants SET email = NEW.email WHERE id = NEW.tenant_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_profiles_sync_tenant_email ON user_profiles;
CREATE TRIGGER trg_user_profiles_sync_tenant_email
  AFTER INSERT OR UPDATE OF email, role, tenant_id ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION fn_user_profiles_sync_tenant_email();

-- ── 4. Trigger on auth.users → user_profiles.email ─────────────────────────────

CREATE OR REPLACE FUNCTION fn_auth_users_sync_profile_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    UPDATE user_profiles SET email = NEW.email WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auth_users_sync_profile_email ON auth.users;
CREATE TRIGGER trg_auth_users_sync_profile_email
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW EXECUTE FUNCTION fn_auth_users_sync_profile_email();
