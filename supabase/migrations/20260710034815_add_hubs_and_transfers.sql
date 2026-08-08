/*
# Hub & Transfer Management

## Summary
Adds the infrastructure for Hub & Transfer Management in CargoLio.
Hubs are physical warehouse/transfer locations. Transfers track the movement
of shipments between drivers, hubs, or combinations thereof.

## New Tables

### hubs
Stores physical hub locations (warehouses, sorting facilities, transfer points).
- id, tenant_id (tenant isolation)
- name — display name (e.g., "Downtown Hub")
- code — short identifier (e.g., "DTW")
- address, city, state, zip, country
- contact_name, contact_phone, contact_email
- lat, lng — GPS coordinates for map display
- active — soft-delete / enable-disable
- notes
- created_at, updated_at

### transfers
Records every custody transfer event between drivers and/or hubs.
- id, tenant_id (tenant isolation)
- shipment_id — FK to delivery_orders (the shipment being transferred)
- package_ids — array of package UUIDs included in this transfer (empty = all)
- transfer_type — enum: driver_to_hub | hub_to_driver | hub_to_hub | driver_to_driver
- from_driver_id, from_driver_name — source driver (nullable)
- from_hub_id, from_hub_name — source hub (nullable)
- to_driver_id, to_driver_name — destination driver (nullable)
- to_hub_id, to_hub_name — destination hub (nullable)
- status — pending | in_progress | completed | cancelled
- initiated_by, initiated_by_type — who created the transfer
- confirmed_by, confirmed_by_type — who confirmed receipt
- barcode_value — the barcode scanned to confirm the transfer
- notes
- scheduled_at — planned transfer time (optional)
- initiated_at — when transfer was created
- completed_at — when transfer was confirmed complete
- created_at

## Security
- RLS enabled on both tables
- Tenant-scoped CRUD policies using current_tenant_id() function
  (matching existing pattern from multi_tenant_saas_architecture migration)
*/

-- ── hubs ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS hubs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  code          TEXT NOT NULL DEFAULT '',
  address       TEXT NOT NULL DEFAULT '',
  city          TEXT NOT NULL DEFAULT '',
  state         TEXT NOT NULL DEFAULT '',
  zip           TEXT NOT NULL DEFAULT '',
  country       TEXT NOT NULL DEFAULT 'US',
  contact_name  TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  lat           NUMERIC(10,7),
  lng           NUMERIC(10,7),
  active        BOOLEAN NOT NULL DEFAULT true,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hubs_tenant_id ON hubs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_hubs_active ON hubs(tenant_id, active);

ALTER TABLE hubs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_hubs" ON hubs;
CREATE POLICY "select_hubs" ON hubs FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_hubs" ON hubs;
CREATE POLICY "insert_hubs" ON hubs FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_hubs" ON hubs;
CREATE POLICY "update_hubs" ON hubs FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_hubs" ON hubs;
CREATE POLICY "delete_hubs" ON hubs FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── transfers ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS transfers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  shipment_id         UUID NOT NULL REFERENCES delivery_orders(id) ON DELETE CASCADE,
  package_ids         UUID[] NOT NULL DEFAULT '{}',
  transfer_type       TEXT NOT NULL DEFAULT 'hub_to_driver'
                        CHECK (transfer_type IN ('driver_to_hub','hub_to_driver','hub_to_hub','driver_to_driver')),
  from_driver_id      UUID REFERENCES driver_profiles(id) ON DELETE SET NULL,
  from_driver_name    TEXT NOT NULL DEFAULT '',
  from_hub_id         UUID REFERENCES hubs(id) ON DELETE SET NULL,
  from_hub_name       TEXT NOT NULL DEFAULT '',
  to_driver_id        UUID REFERENCES driver_profiles(id) ON DELETE SET NULL,
  to_driver_name      TEXT NOT NULL DEFAULT '',
  to_hub_id           UUID REFERENCES hubs(id) ON DELETE SET NULL,
  to_hub_name         TEXT NOT NULL DEFAULT '',
  status              TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','in_progress','completed','cancelled')),
  initiated_by        TEXT NOT NULL DEFAULT '',
  initiated_by_type   TEXT NOT NULL DEFAULT 'dispatcher',
  confirmed_by        TEXT NOT NULL DEFAULT '',
  confirmed_by_type   TEXT NOT NULL DEFAULT '',
  barcode_value       TEXT,
  notes               TEXT,
  scheduled_at        TIMESTAMPTZ,
  initiated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_transfers_tenant_id   ON transfers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_transfers_shipment_id ON transfers(shipment_id);
CREATE INDEX IF NOT EXISTS idx_transfers_status      ON transfers(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_transfers_from_hub    ON transfers(from_hub_id) WHERE from_hub_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transfers_to_hub      ON transfers(to_hub_id) WHERE to_hub_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transfers_created_at  ON transfers(created_at DESC);

ALTER TABLE transfers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_transfers" ON transfers;
CREATE POLICY "select_transfers" ON transfers FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_transfers" ON transfers;
CREATE POLICY "insert_transfers" ON transfers FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_transfers" ON transfers;
CREATE POLICY "update_transfers" ON transfers FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_transfers" ON transfers;
CREATE POLICY "delete_transfers" ON transfers FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── Extend delivery_orders with current_hub_id ────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'current_hub_id'
  ) THEN
    ALTER TABLE delivery_orders ADD COLUMN current_hub_id UUID REFERENCES hubs(id) ON DELETE SET NULL;
    ALTER TABLE delivery_orders ADD COLUMN current_hub_name TEXT NOT NULL DEFAULT '';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_delivery_orders_current_hub ON delivery_orders(current_hub_id) WHERE current_hub_id IS NOT NULL;
