/*
# Fix INSERT RLS policies — inline subquery replaces current_tenant_id() function call

## Problem
INSERT policies using `WITH CHECK (tenant_id = current_tenant_id())` were throwing
"new row violates row-level security policy" for authenticated users even when their
tenant_id is set correctly. This happens because PostgreSQL evaluates STABLE function
calls in WITH CHECK policies differently from SELECT policies — the function result can
be evaluated in a context where `auth.uid()` returns NULL, causing `current_tenant_id()`
to return NULL, making `tenant_id = NULL` always evaluate to false.

## Fix
Replace the function call with an inline subquery for all INSERT policies:
  `tenant_id = (SELECT up.tenant_id FROM user_profiles up WHERE up.id = auth.uid())`

The inline subquery runs in the current execution context where `auth.uid()` is always
correct, avoiding any caching or evaluation-context issues with STABLE functions.

The SELECT on user_profiles is permitted by the existing user_profiles policy:
  `id = auth.uid()` — each user can always query their own row.

## Tables Fixed
- `address_book` — INSERT policy
- `routine_deliveries` — INSERT policy
- `delivery_orders` — INSERT policy

## Additional Changes
- address_book and routine_deliveries SELECT/UPDATE/DELETE policies now include
  `OR current_user_role() = 'super_admin'` to match the consistent pattern used
  by all other tenant-scoped tables in this app (sticky_notes, calendar_events, etc.)

## Security
All changes maintain full tenant isolation. Authenticated users can only access
rows belonging to their own tenant. Super admins can read/update/delete any tenant's
address book entries but cannot insert (since they have no tenant_id themselves).
*/

-- ── address_book: replace all 4 policies ─────────────────────────────────────

DROP POLICY IF EXISTS "select_address_book" ON address_book;
CREATE POLICY "select_address_book" ON address_book FOR SELECT
  TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS "insert_address_book" ON address_book;
CREATE POLICY "insert_address_book" ON address_book FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id = (
      SELECT up.tenant_id FROM user_profiles up WHERE up.id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "update_address_book" ON address_book;
CREATE POLICY "update_address_book" ON address_book FOR UPDATE
  TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_user_role() = 'super_admin'
  )
  WITH CHECK (
    tenant_id = (
      SELECT up.tenant_id FROM user_profiles up WHERE up.id = auth.uid()
    )
    OR current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS "delete_address_book" ON address_book;
CREATE POLICY "delete_address_book" ON address_book FOR DELETE
  TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_user_role() = 'super_admin'
  );

-- ── routine_deliveries: replace all 4 policies ───────────────────────────────

DROP POLICY IF EXISTS "select_routine_deliveries" ON routine_deliveries;
CREATE POLICY "select_routine_deliveries" ON routine_deliveries FOR SELECT
  TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS "insert_routine_deliveries" ON routine_deliveries;
CREATE POLICY "insert_routine_deliveries" ON routine_deliveries FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id = (
      SELECT up.tenant_id FROM user_profiles up WHERE up.id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "update_routine_deliveries" ON routine_deliveries;
CREATE POLICY "update_routine_deliveries" ON routine_deliveries FOR UPDATE
  TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_user_role() = 'super_admin'
  )
  WITH CHECK (
    tenant_id = (
      SELECT up.tenant_id FROM user_profiles up WHERE up.id = auth.uid()
    )
    OR current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS "delete_routine_deliveries" ON routine_deliveries;
CREATE POLICY "delete_routine_deliveries" ON routine_deliveries FOR DELETE
  TO authenticated
  USING (
    tenant_id = current_tenant_id()
    OR current_user_role() = 'super_admin'
  );

-- ── delivery_orders: fix INSERT policy ───────────────────────────────────────

DROP POLICY IF EXISTS "insert_delivery_orders" ON delivery_orders;
CREATE POLICY "insert_delivery_orders" ON delivery_orders FOR INSERT
  TO authenticated
  WITH CHECK (
    tenant_id = (
      SELECT up.tenant_id FROM user_profiles up WHERE up.id = auth.uid()
    )
  );
