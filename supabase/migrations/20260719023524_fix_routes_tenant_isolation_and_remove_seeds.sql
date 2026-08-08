-- Drop the overly permissive anon_ policies that bypass tenant isolation
-- on both routes and route_stops tables.

DROP POLICY IF EXISTS "anon_select_routes" ON routes;
DROP POLICY IF EXISTS "anon_insert_routes" ON routes;
DROP POLICY IF EXISTS "anon_update_routes" ON routes;
DROP POLICY IF EXISTS "anon_delete_routes" ON routes;

DROP POLICY IF EXISTS "anon_select_route_stops" ON route_stops;
DROP POLICY IF EXISTS "anon_insert_route_stops" ON route_stops;
DROP POLICY IF EXISTS "anon_update_route_stops" ON route_stops;
DROP POLICY IF EXISTS "anon_delete_route_stops" ON route_stops;

-- Ensure tenant-scoped policies exist on route_stops
DROP POLICY IF EXISTS "rs_select" ON route_stops;
DROP POLICY IF EXISTS "rs_insert" ON route_stops;
DROP POLICY IF EXISTS "rs_update" ON route_stops;
DROP POLICY IF EXISTS "rs_delete" ON route_stops;

CREATE POLICY "rs_select" ON route_stops FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM routes r
      WHERE r.id = route_stops.route_id
        AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
    )
  );

CREATE POLICY "rs_insert" ON route_stops FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM routes r
      WHERE r.id = route_stops.route_id
        AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
    )
  );

CREATE POLICY "rs_update" ON route_stops FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM routes r
      WHERE r.id = route_stops.route_id
        AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
    )
  );

CREATE POLICY "rs_delete" ON route_stops FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM routes r
      WHERE r.id = route_stops.route_id
        AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
    )
  );

-- Delete the seeded demo routes (and their stops via CASCADE)
DELETE FROM routes WHERE route_number IN ('R-1040', 'R-1041', 'R-1042', 'R-1043');
