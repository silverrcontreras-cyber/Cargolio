-- Add email column to user_profiles for easy lookup / SuperAdmin management
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS email text;
CREATE INDEX IF NOT EXISTS user_profiles_email_idx ON user_profiles(email);

-- Update register_new_tenant to also save email to user_profiles
CREATE OR REPLACE FUNCTION register_new_tenant(
  p_company_name  text,
  p_company_slug  text,
  p_admin_user_id uuid,
  p_first_name    text DEFAULT '',
  p_last_name     text DEFAULT '',
  p_email         text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_id        uuid;
  v_existing_profile uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = p_company_slug) THEN
    RETURN jsonb_build_object('error', 'Company URL already taken. Please choose another.');
  END IF;
  SELECT id INTO v_existing_profile FROM user_profiles WHERE id = p_admin_user_id;
  IF FOUND THEN
    RETURN jsonb_build_object('error', 'User already has a profile.');
  END IF;
  INSERT INTO tenants (name, slug, email)
  VALUES (p_company_name, p_company_slug, p_email)
  RETURNING id INTO v_tenant_id;
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name, email)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name, p_email);
  RETURN jsonb_build_object('tenant_id', v_tenant_id, 'role', 'admin');
END;
$$;
