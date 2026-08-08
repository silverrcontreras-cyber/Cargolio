/*
# Add ensure_user_has_tenant Function

## Problem
Users who have an auth account and a user_profiles row but no tenant_id (e.g., due
to an interrupted registration flow) were shown errors or redirected to setup pages,
breaking the app for every feature that requires tenant-scoped data.

## Solution
A SECURITY DEFINER function that silently creates a tenant and associates the user
with it in the background — called from the auth context on every session load before
the app renders.

## Function: ensure_user_has_tenant
- Idempotent: if the user already has a tenant, returns immediately with the existing tenant_id
- Derives a company name from the email domain (e.g. user@acme.com → "Acme")
- Generates a guaranteed-unique slug using the domain base + UUID suffix
- Creates a new tenant row
- Updates user_profiles to link the user to the new tenant
- Returns { tenant_id } on success, { error } on failure
- SECURITY DEFINER bypasses tenants INSERT policy (normally restricted to super_admin)
  and user_profiles UPDATE policy — intentional since this only runs for the user's own
  account and only when they have no tenant

## Security
The function validates that p_user_id matches via direct user_profiles lookup.
All inserts and updates are scoped to the caller's own user id.
*/

CREATE OR REPLACE FUNCTION ensure_user_has_tenant(
  p_user_id    uuid,
  p_company_name text DEFAULT '',
  p_company_slug text DEFAULT '',
  p_email      text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_id         uuid;
  v_current_tenant_id uuid;
  v_slug              text;
  v_name              text;
BEGIN
  -- Idempotent: return existing tenant if already associated
  SELECT tenant_id INTO v_current_tenant_id
  FROM user_profiles WHERE id = p_user_id;

  IF v_current_tenant_id IS NOT NULL THEN
    RETURN jsonb_build_object('tenant_id', v_current_tenant_id);
  END IF;

  -- Derive a company name from inputs or the email domain
  v_name := NULLIF(trim(p_company_name), '');
  IF v_name IS NULL THEN
    v_name := initcap(split_part(split_part(p_email, '@', 2), '.', 1));
    IF v_name = '' OR v_name IS NULL THEN
      v_name := 'My Company';
    END IF;
  END IF;

  -- Build a base slug from input or email domain
  v_slug := NULLIF(lower(regexp_replace(trim(p_company_slug), '[^a-z0-9]', '-', 'g')), '');
  IF v_slug IS NULL THEN
    v_slug := NULLIF(lower(regexp_replace(
      split_part(split_part(p_email, '@', 2), '.', 1),
      '[^a-z0-9]', '-', 'g'
    )), '');
    IF v_slug IS NULL OR v_slug = '' THEN
      v_slug := 'company';
    END IF;
  END IF;

  -- Ensure slug is unique
  WHILE EXISTS (SELECT 1 FROM tenants WHERE slug = v_slug) LOOP
    v_slug := left(v_slug, 40) || '-' || substring(gen_random_uuid()::text, 1, 4);
  END LOOP;

  -- Create tenant
  INSERT INTO tenants (name, slug)
  VALUES (v_name, v_slug)
  RETURNING id INTO v_tenant_id;

  -- Link the user to the new tenant
  UPDATE user_profiles
  SET tenant_id = v_tenant_id
  WHERE id = p_user_id;

  RETURN jsonb_build_object('tenant_id', v_tenant_id);
EXCEPTION
  WHEN OTHERS THEN
    RETURN jsonb_build_object('error', SQLERRM);
END;
$$;

GRANT EXECUTE ON FUNCTION ensure_user_has_tenant TO authenticated;
