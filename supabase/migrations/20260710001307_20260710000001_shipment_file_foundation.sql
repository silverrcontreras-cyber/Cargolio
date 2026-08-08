/*
# Shipment File Foundation

Establishes the complete data layer for the CargoLio Shipment File — a permanent,
central record for every shipment in the system. No existing data is modified.

## Changes to Existing Tables

### delivery_orders (3 new nullable columns)
- `billing_reference` TEXT — external billing or PO reference number
- `invoice_id` UUID nullable — links to a generated invoice record
- `route_id` UUID nullable — links to an assigned route (FK to routes table)

## New Tables

### shipment_activity_log
Full audit trail for every shipment. Records status changes, assignments, notes,
scans, GPS updates, POD captures, and invoice linking. Designed so future
Automation and Notifications systems can subscribe to these events.

### shipment_gps_history
Time-series GPS pings for a shipment. Enables live tracking playback, route replay,
chain-of-custody location proof, and future Driver Hours verification.

### shipment_barcode_history
Every barcode/QR scan event. Powers Chain of Custody verification and supports
future Hub & Transfer management (hub_in / hub_out scan types).

### shipment_attachments
File attachments per shipment. Stores documents, labels, customs forms. Each row
references a Supabase Storage path plus a public URL for display/download.

## Security
- RLS enabled on all four new tables.
- Scoped to authenticated users via current_tenant_id() / current_user_role()
  helper functions (already defined in the multi_tenant_saas_architecture migration).
- super_admin role can SELECT across all tenants.

## Notes
1. No existing rows are modified or deleted.
2. New delivery_orders columns are fully nullable — backward compatible.
3. route_id references the existing routes table with ON DELETE SET NULL.
*/

-- ── Extend delivery_orders ────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'billing_reference'
  ) THEN
    ALTER TABLE delivery_orders ADD COLUMN billing_reference TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'invoice_id'
  ) THEN
    ALTER TABLE delivery_orders ADD COLUMN invoice_id UUID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'route_id'
  ) THEN
    ALTER TABLE delivery_orders ADD COLUMN route_id UUID REFERENCES routes(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_delivery_orders_route_id   ON delivery_orders(route_id);
CREATE INDEX IF NOT EXISTS idx_delivery_orders_invoice_id ON delivery_orders(invoice_id);

-- ── shipment_activity_log ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS shipment_activity_log (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id  UUID        NOT NULL REFERENCES delivery_orders(id) ON DELETE CASCADE,
  tenant_id    UUID        NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  event_type   TEXT        NOT NULL DEFAULT 'custom',
  event_label  TEXT        NOT NULL,
  old_value    TEXT,
  new_value    TEXT,
  actor_name   TEXT        NOT NULL DEFAULT 'System',
  actor_type   TEXT        NOT NULL DEFAULT 'system',
  metadata     JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_shipment_id ON shipment_activity_log(shipment_id);
CREATE INDEX IF NOT EXISTS idx_activity_tenant_id   ON shipment_activity_log(tenant_id);
CREATE INDEX IF NOT EXISTS idx_activity_created_at  ON shipment_activity_log(created_at DESC);

ALTER TABLE shipment_activity_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_activity_log" ON shipment_activity_log;
CREATE POLICY "select_activity_log" ON shipment_activity_log FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_activity_log" ON shipment_activity_log;
CREATE POLICY "insert_activity_log" ON shipment_activity_log FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_activity_log" ON shipment_activity_log;
CREATE POLICY "update_activity_log" ON shipment_activity_log FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_activity_log" ON shipment_activity_log;
CREATE POLICY "delete_activity_log" ON shipment_activity_log FOR DELETE
  TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── shipment_gps_history ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS shipment_gps_history (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID        NOT NULL REFERENCES delivery_orders(id) ON DELETE CASCADE,
  tenant_id   UUID        NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  lat         NUMERIC(10,7) NOT NULL,
  lng         NUMERIC(10,7) NOT NULL,
  address     TEXT,
  speed_mph   NUMERIC(6,2),
  heading     NUMERIC(5,2),
  source      TEXT        NOT NULL DEFAULT 'driver_app',
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_gps_shipment_id  ON shipment_gps_history(shipment_id);
CREATE INDEX IF NOT EXISTS idx_gps_tenant_id    ON shipment_gps_history(tenant_id);
CREATE INDEX IF NOT EXISTS idx_gps_captured_at  ON shipment_gps_history(captured_at DESC);

ALTER TABLE shipment_gps_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_gps_history" ON shipment_gps_history;
CREATE POLICY "select_gps_history" ON shipment_gps_history FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_gps_history" ON shipment_gps_history;
CREATE POLICY "insert_gps_history" ON shipment_gps_history FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_gps_history" ON shipment_gps_history;
CREATE POLICY "update_gps_history" ON shipment_gps_history FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_gps_history" ON shipment_gps_history;
CREATE POLICY "delete_gps_history" ON shipment_gps_history FOR DELETE
  TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── shipment_barcode_history ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS shipment_barcode_history (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id     UUID        NOT NULL REFERENCES delivery_orders(id) ON DELETE CASCADE,
  tenant_id       UUID        NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  barcode_value   TEXT        NOT NULL,
  scan_type       TEXT        NOT NULL DEFAULT 'manual',
  scan_result     TEXT        NOT NULL DEFAULT 'success',
  scanned_by      TEXT        NOT NULL DEFAULT '',
  scanned_by_type TEXT        NOT NULL DEFAULT 'dispatcher',
  location_label  TEXT,
  lat             NUMERIC(10,7),
  lng             NUMERIC(10,7),
  notes           TEXT,
  scanned_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_barcode_shipment_id ON shipment_barcode_history(shipment_id);
CREATE INDEX IF NOT EXISTS idx_barcode_tenant_id   ON shipment_barcode_history(tenant_id);
CREATE INDEX IF NOT EXISTS idx_barcode_scanned_at  ON shipment_barcode_history(scanned_at DESC);

ALTER TABLE shipment_barcode_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_barcode_history" ON shipment_barcode_history;
CREATE POLICY "select_barcode_history" ON shipment_barcode_history FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_barcode_history" ON shipment_barcode_history;
CREATE POLICY "insert_barcode_history" ON shipment_barcode_history FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_barcode_history" ON shipment_barcode_history;
CREATE POLICY "update_barcode_history" ON shipment_barcode_history FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_barcode_history" ON shipment_barcode_history;
CREATE POLICY "delete_barcode_history" ON shipment_barcode_history FOR DELETE
  TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── shipment_attachments ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS shipment_attachments (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id  UUID        NOT NULL REFERENCES delivery_orders(id) ON DELETE CASCADE,
  tenant_id    UUID        NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  file_name    TEXT        NOT NULL,
  file_type    TEXT        NOT NULL DEFAULT 'application/octet-stream',
  file_size    INTEGER     NOT NULL DEFAULT 0,
  storage_path TEXT        NOT NULL DEFAULT '',
  file_url     TEXT        NOT NULL DEFAULT '',
  category     TEXT        NOT NULL DEFAULT 'document',
  uploaded_by  TEXT        NOT NULL DEFAULT '',
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attachments_shipment_id ON shipment_attachments(shipment_id);
CREATE INDEX IF NOT EXISTS idx_attachments_tenant_id   ON shipment_attachments(tenant_id);

ALTER TABLE shipment_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_attachments" ON shipment_attachments;
CREATE POLICY "select_attachments" ON shipment_attachments FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_attachments" ON shipment_attachments;
CREATE POLICY "insert_attachments" ON shipment_attachments FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_attachments" ON shipment_attachments;
CREATE POLICY "update_attachments" ON shipment_attachments FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_attachments" ON shipment_attachments;
CREATE POLICY "delete_attachments" ON shipment_attachments FOR DELETE
  TO authenticated
  USING (tenant_id = current_tenant_id());
