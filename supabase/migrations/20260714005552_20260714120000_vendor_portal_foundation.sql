/*
# Vendor Portal Foundation

## Purpose
Add the relational plumbing needed for a standalone Vendor Portal where each
vendor sees ONLY their own shipments, invoices, labels, chats, and notifications.
Until now vendor linkage on `delivery_orders` was free-text (`vendor_company`).
This migration adds proper `vendor_id` FK columns, vendor-scoped RLS policies,
shipment templates, saved locations, vendor users, and notification preferences.

## New Tables
1. `vendor_saved_locations` — pickup/delivery locations saved by the vendor for autofill
2. `shipment_templates` — reusable shipment drafts created by the vendor
3. `vendor_users` — sub-accounts within a vendor company (users & permissions)
4. `vendor_notification_prefs` — per-vendor notification preference toggles

## Modified Tables
- `delivery_orders` — add `vendor_id uuid` FK → `vendor_profiles(id)` (nullable for backfill)
- `invoices` — add `vendor_id uuid` FK → `vendor_profiles(id)` (nullable)
- `chat_sessions` — add `vendor_id uuid` FK → `vendor_profiles(id)` (nullable)
- `system_notifications` — add `vendor_id uuid` FK → `vendor_profiles(id)` (nullable)

## Security
- RLS enabled on all 4 new tables with vendor-scoped policies.
- A vendor can only see rows where `vendor_id` matches the vendor_profiles row
  linked to their auth user id (`vendor_profiles.auth_user_id = auth.uid()`).
- A helper function `current_vendor_id()` resolves the caller's vendor_profiles.id.
- Existing tenant-scoped policies remain — vendor policies are additive (vendors
  are `authenticated` and get their own narrower policies).

## Notes
1. `vendor_id` columns are nullable so existing rows are not lost.
2. Backfill: set `vendor_id` on `delivery_orders` where `vendor_company` matches
   a vendor_profiles.company name within the same tenant.
3. Vendor users table allows multiple people per vendor company with role-based
   permissions (owner / admin / member).
*/

-- ── Helper function: resolve the current vendor's vendor_profiles.id ──────────
CREATE OR REPLACE FUNCTION current_vendor_id()
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT vp.id FROM vendor_profiles vp
  WHERE vp.auth_user_id = auth.uid()
  LIMIT 1;
$$;

-- ── Add vendor_id FK columns (nullable, idempotent) ──────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'vendor_id') THEN
    ALTER TABLE delivery_orders ADD COLUMN vendor_id uuid REFERENCES vendor_profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'invoices' AND column_name = 'vendor_id') THEN
    ALTER TABLE invoices ADD COLUMN vendor_id uuid REFERENCES vendor_profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'chat_sessions' AND column_name = 'vendor_id') THEN
    ALTER TABLE chat_sessions ADD COLUMN vendor_id uuid REFERENCES vendor_profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'system_notifications' AND column_name = 'vendor_id') THEN
    ALTER TABLE system_notifications ADD COLUMN vendor_id uuid REFERENCES vendor_profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ── Backfill vendor_id on delivery_orders by matching company name ───────────
UPDATE delivery_orders d
SET vendor_id = vp.id
FROM vendor_profiles vp
WHERE d.vendor_company IS NOT NULL
  AND d.vendor_company <> ''
  AND d.vendor_company = vp.company
  AND d.tenant_id = vp.tenant_id
  AND d.vendor_id IS NULL;

-- ── Backfill vendor_id on invoices where entity_type = 'vendor' ──────────────
UPDATE invoices i
SET vendor_id = vp.id
FROM vendor_profiles vp
WHERE i.inv_type = 'vendor'
  AND i.entity_id IS NOT NULL
  AND i.entity_id::text = vp.id::text
  AND i.tenant_id = vp.tenant_id
  AND i.vendor_id IS NULL;

-- ── Indexes for vendor-scoped queries ────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_delivery_orders_vendor_id ON delivery_orders(vendor_id);
CREATE INDEX IF NOT EXISTS idx_invoices_vendor_id ON invoices(vendor_id);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_vendor_id ON chat_sessions(vendor_id);
CREATE INDEX IF NOT EXISTS idx_system_notifications_vendor_id ON system_notifications(vendor_id);

-- ════════════════════════════════════════════════════════════════════════════
-- Table 1: vendor_saved_locations
-- ════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS vendor_saved_locations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id   uuid NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  type        text NOT NULL DEFAULT 'pickup' CHECK (type IN ('pickup', 'delivery', 'both')),
  label       text NOT NULL,
  company_name text,
  contact_name text,
  phone       text,
  email       text,
  address     text NOT NULL,
  notes       text,
  is_favorite boolean DEFAULT false,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

ALTER TABLE vendor_saved_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vsl_select" ON vendor_saved_locations;
CREATE POLICY "vsl_select" ON vendor_saved_locations FOR SELECT
  TO authenticated USING (vendor_id = current_vendor_id() OR current_user_role() IN ('admin','super_admin','dispatcher'));

DROP POLICY IF EXISTS "vsl_insert" ON vendor_saved_locations;
CREATE POLICY "vsl_insert" ON vendor_saved_locations FOR INSERT
  TO authenticated WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vsl_update" ON vendor_saved_locations;
CREATE POLICY "vsl_update" ON vendor_saved_locations FOR UPDATE
  TO authenticated USING (vendor_id = current_vendor_id()) WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vsl_delete" ON vendor_saved_locations;
CREATE POLICY "vsl_delete" ON vendor_saved_locations FOR DELETE
  TO authenticated USING (vendor_id = current_vendor_id());

-- ════════════════════════════════════════════════════════════════════════════
-- Table 2: shipment_templates
-- ════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS shipment_templates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id       uuid NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id       uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  name            text NOT NULL,
  description     text,
  -- Pre-filled shipment fields
  pickup_address      text,
  pickup_contact_name text,
  pickup_contact_phone text,
  pickup_contact_email text,
  delivery_address    text,
  recipient_name      text,
  recipient_phone     text,
  recipient_email     text,
  item_description    text,
  package_size        text,
  weight              text,
  package_count       int DEFAULT 1,
  special_instructions text,
  priority            text DEFAULT 'normal',
  shipment_type       text,
  revenue             numeric(10,2),
  is_favorite         boolean DEFAULT false,
  created_at      timestamptz DEFAULT now(),
  updated_at      timestamptz DEFAULT now()
);

ALTER TABLE shipment_templates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "st_select" ON shipment_templates;
CREATE POLICY "st_select" ON shipment_templates FOR SELECT
  TO authenticated USING (vendor_id = current_vendor_id() OR current_user_role() IN ('admin','super_admin','dispatcher'));

DROP POLICY IF EXISTS "st_insert" ON shipment_templates;
CREATE POLICY "st_insert" ON shipment_templates FOR INSERT
  TO authenticated WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "st_update" ON shipment_templates;
CREATE POLICY "st_update" ON shipment_templates FOR UPDATE
  TO authenticated USING (vendor_id = current_vendor_id()) WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "st_delete" ON shipment_templates;
CREATE POLICY "st_delete" ON shipment_templates FOR DELETE
  TO authenticated USING (vendor_id = current_vendor_id());

-- ════════════════════════════════════════════════════════════════════════════
-- Table 3: vendor_users
-- ════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS vendor_users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id     uuid NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id     uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  auth_user_id  uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name    text NOT NULL,
  last_name     text NOT NULL,
  email         text NOT NULL,
  phone         text,
  role          text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  is_active     boolean DEFAULT true,
  permissions   jsonb DEFAULT '{}'::jsonb,
  created_at    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now(),
  UNIQUE(vendor_id, email)
);

ALTER TABLE vendor_users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vu_select" ON vendor_users;
CREATE POLICY "vu_select" ON vendor_users FOR SELECT
  TO authenticated USING (vendor_id = current_vendor_id() OR current_user_role() IN ('admin','super_admin','dispatcher'));

DROP POLICY IF EXISTS "vu_insert" ON vendor_users;
CREATE POLICY "vu_insert" ON vendor_users FOR INSERT
  TO authenticated WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vu_update" ON vendor_users;
CREATE POLICY "vu_update" ON vendor_users FOR UPDATE
  TO authenticated USING (vendor_id = current_vendor_id()) WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vu_delete" ON vendor_users;
CREATE POLICY "vu_delete" ON vendor_users FOR DELETE
  TO authenticated USING (vendor_id = current_vendor_id());

-- ════════════════════════════════════════════════════════════════════════════
-- Table 4: vendor_notification_prefs
-- ════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS vendor_notification_prefs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id         uuid NOT NULL UNIQUE REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id         uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  driver_assigned   boolean DEFAULT true,
  driver_arrived    boolean DEFAULT true,
  pickup_completed  boolean DEFAULT true,
  delivered         boolean DEFAULT true,
  invoice_available boolean DEFAULT true,
  payment_reminder  boolean DEFAULT true,
  system_updates    boolean DEFAULT true,
  email_enabled     boolean DEFAULT true,
  sms_enabled       boolean DEFAULT false,
  created_at        timestamptz DEFAULT now(),
  updated_at        timestamptz DEFAULT now()
);

ALTER TABLE vendor_notification_prefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vnp_select" ON vendor_notification_prefs;
CREATE POLICY "vnp_select" ON vendor_notification_prefs FOR SELECT
  TO authenticated USING (vendor_id = current_vendor_id() OR current_user_role() IN ('admin','super_admin','dispatcher'));

DROP POLICY IF EXISTS "vnp_insert" ON vendor_notification_prefs;
CREATE POLICY "vnp_insert" ON vendor_notification_prefs FOR INSERT
  TO authenticated WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vnp_update" ON vendor_notification_prefs;
CREATE POLICY "vnp_update" ON vendor_notification_prefs FOR UPDATE
  TO authenticated USING (vendor_id = current_vendor_id()) WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vnp_delete" ON vendor_notification_prefs;
CREATE POLICY "vnp_delete" ON vendor_notification_prefs FOR DELETE
  TO authenticated USING (vendor_id = current_vendor_id());

-- ── Vendor-scoped RLS on delivery_orders (additive to existing tenant policies) ──
-- Vendors can only see orders where vendor_id matches their vendor_profiles.id
DROP POLICY IF EXISTS "vendor_select_delivery_orders" ON delivery_orders;
CREATE POLICY "vendor_select_delivery_orders" ON delivery_orders FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND vendor_id = current_vendor_id()
  );

DROP POLICY IF EXISTS "vendor_insert_delivery_orders" ON delivery_orders;
CREATE POLICY "vendor_insert_delivery_orders" ON delivery_orders FOR INSERT
  TO authenticated
  WITH CHECK (
    current_user_role() = 'vendor' AND vendor_id = current_vendor_id()
  );

DROP POLICY IF EXISTS "vendor_update_delivery_orders" ON delivery_orders;
CREATE POLICY "vendor_update_delivery_orders" ON delivery_orders FOR UPDATE
  TO authenticated
  USING (current_user_role() = 'vendor' AND vendor_id = current_vendor_id())
  WITH CHECK (current_user_role() = 'vendor' AND vendor_id = current_vendor_id());

-- ── Vendor-scoped RLS on invoices ────────────────────────────────────────────
DROP POLICY IF EXISTS "vendor_select_invoices" ON invoices;
CREATE POLICY "vendor_select_invoices" ON invoices FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND vendor_id = current_vendor_id()
  );

-- ── Vendor-scoped RLS on chat_sessions ───────────────────────────────────────
-- Vendor sees sessions where vendor_id matches, OR the Cargolio Support session
-- (contact_type = 'super_admin' and vendor_id matches)
DROP POLICY IF EXISTS "vendor_select_chat_sessions" ON chat_sessions;
CREATE POLICY "vendor_select_chat_sessions" ON chat_sessions FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND vendor_id = current_vendor_id()
  );

DROP POLICY IF EXISTS "vendor_insert_chat_messages" ON chat_messages;
CREATE POLICY "vendor_insert_chat_messages" ON chat_messages FOR INSERT
  TO authenticated
  WITH CHECK (
    current_user_role() = 'vendor' AND
    EXISTS (
      SELECT 1 FROM chat_sessions cs
      WHERE cs.id = chat_messages.session_id
        AND cs.vendor_id = current_vendor_id()
    )
  );

-- ── Vendor-scoped RLS on system_notifications ────────────────────────────────
DROP POLICY IF EXISTS "vendor_select_notifications" ON system_notifications;
CREATE POLICY "vendor_select_notifications" ON system_notifications FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND vendor_id = current_vendor_id()
  );

DROP POLICY IF EXISTS "vendor_update_notifications" ON system_notifications;
CREATE POLICY "vendor_update_notifications" ON system_notifications FOR UPDATE
  TO authenticated
  USING (current_user_role() = 'vendor' AND vendor_id = current_vendor_id())
  WITH CHECK (current_user_role() = 'vendor' AND vendor_id = current_vendor_id());

-- ── Vendor can read shipment child tables (packages, activity, gps, barcode, pod) ──
-- These are scoped through delivery_orders.vendor_id
DROP POLICY IF EXISTS "vendor_select_packages" ON shipment_packages;
CREATE POLICY "vendor_select_packages" ON shipment_packages FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND
    EXISTS (
      SELECT 1 FROM delivery_orders d
      WHERE d.id = shipment_packages.shipment_id
        AND d.vendor_id = current_vendor_id()
    )
  );

DROP POLICY IF EXISTS "vendor_select_activity_log" ON shipment_activity_log;
CREATE POLICY "vendor_select_activity_log" ON shipment_activity_log FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND
    EXISTS (
      SELECT 1 FROM delivery_orders d
      WHERE d.id = shipment_activity_log.shipment_id
        AND d.vendor_id = current_vendor_id()
    )
  );

DROP POLICY IF EXISTS "vendor_select_gps_history" ON shipment_gps_history;
CREATE POLICY "vendor_select_gps_history" ON shipment_gps_history FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND
    EXISTS (
      SELECT 1 FROM delivery_orders d
      WHERE d.id = shipment_gps_history.shipment_id
        AND d.vendor_id = current_vendor_id()
    )
  );

DROP POLICY IF EXISTS "vendor_select_barcode_history" ON shipment_barcode_history;
CREATE POLICY "vendor_select_barcode_history" ON shipment_barcode_history FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND
    EXISTS (
      SELECT 1 FROM delivery_orders d
      WHERE d.id = shipment_barcode_history.shipment_id
        AND d.vendor_id = current_vendor_id()
    )
  );

DROP POLICY IF EXISTS "vendor_select_attachments" ON shipment_attachments;
CREATE POLICY "vendor_select_attachments" ON shipment_attachments FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND
    EXISTS (
      SELECT 1 FROM delivery_orders d
      WHERE d.id = shipment_attachments.shipment_id
        AND d.vendor_id = current_vendor_id()
    )
  );

DROP POLICY IF EXISTS "vendor_select_pod" ON proof_of_delivery;
CREATE POLICY "vendor_select_pod" ON proof_of_delivery FOR SELECT
  TO authenticated
  USING (
    current_user_role() = 'vendor' AND
    EXISTS (
      SELECT 1 FROM delivery_orders d
      WHERE d.id = proof_of_delivery.delivery_order_id
        AND d.vendor_id = current_vendor_id()
    )
  );

-- ── Vendor can read their own vendor_profiles row ────────────────────────────
DROP POLICY IF EXISTS "vendor_select_own_profile" ON vendor_profiles;
CREATE POLICY "vendor_select_own_profile" ON vendor_profiles FOR SELECT
  TO authenticated
  USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS "vendor_update_own_profile" ON vendor_profiles;
CREATE POLICY "vendor_update_own_profile" ON vendor_profiles FOR UPDATE
  TO authenticated
  USING (auth_user_id = auth.uid())
  WITH CHECK (auth_user_id = auth.uid());
