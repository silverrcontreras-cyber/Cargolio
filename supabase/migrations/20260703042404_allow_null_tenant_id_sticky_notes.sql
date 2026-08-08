-- Allow null tenant_id for sticky_notes (needed for super_admin users who have no tenant)
ALTER TABLE sticky_notes ALTER COLUMN tenant_id DROP NOT NULL;

-- Update RLS to handle null tenant_id: super_admin can insert with null tenant_id
DROP POLICY IF EXISTS sticky_insert ON sticky_notes;
CREATE POLICY "sticky_insert" ON sticky_notes FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id IS NULL
    OR tenant_id = current_tenant_id()
    OR current_tenant_id() IS NULL
    OR current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS sticky_select ON sticky_notes;
CREATE POLICY "sticky_select" ON sticky_notes FOR SELECT TO authenticated
  USING (
    tenant_id IS NULL
    OR tenant_id = current_tenant_id()
    OR current_tenant_id() IS NULL
    OR current_user_role() = 'super_admin'
  );
