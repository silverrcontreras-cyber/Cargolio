
-- Drop the duplicate loose policies (notes_*) and fix the sticky_* policies
-- to handle super_admin users who have null tenant_id

DROP POLICY IF EXISTS notes_delete ON sticky_notes;
DROP POLICY IF EXISTS notes_insert ON sticky_notes;
DROP POLICY IF EXISTS notes_select ON sticky_notes;
DROP POLICY IF EXISTS notes_update ON sticky_notes;

-- Recreate sticky_* policies to also allow users with null tenant_id (super_admin)
-- who are authenticated. A null tenant_id means current_tenant_id() returns null,
-- so we handle that with an explicit OR branch.

DROP POLICY IF EXISTS sticky_select ON sticky_notes;
DROP POLICY IF EXISTS sticky_insert ON sticky_notes;
DROP POLICY IF EXISTS sticky_update ON sticky_notes;
DROP POLICY IF EXISTS sticky_delete ON sticky_notes;

CREATE POLICY "sticky_select" ON sticky_notes FOR SELECT TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_tenant_id() IS NULL
    OR current_user_role() = 'super_admin'
  );

CREATE POLICY "sticky_insert" ON sticky_notes FOR INSERT TO authenticated
  WITH CHECK (
    tenant_id = current_tenant_id()
    OR current_tenant_id() IS NULL
    OR current_user_role() = 'super_admin'
  );

CREATE POLICY "sticky_update" ON sticky_notes FOR UPDATE TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_tenant_id() IS NULL
    OR current_user_role() = 'super_admin'
  )
  WITH CHECK (
    tenant_id = current_tenant_id()
    OR current_tenant_id() IS NULL
    OR current_user_role() = 'super_admin'
  );

CREATE POLICY "sticky_delete" ON sticky_notes FOR DELETE TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_tenant_id() IS NULL
    OR current_user_role() = 'super_admin'
  );

-- Also add pos_x / pos_y columns for free drag positioning
ALTER TABLE sticky_notes
  ADD COLUMN IF NOT EXISTS pos_x integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pos_y integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS width  integer NOT NULL DEFAULT 220,
  ADD COLUMN IF NOT EXISTS height integer NOT NULL DEFAULT 180,
  ADD COLUMN IF NOT EXISTS minimized boolean NOT NULL DEFAULT false;
