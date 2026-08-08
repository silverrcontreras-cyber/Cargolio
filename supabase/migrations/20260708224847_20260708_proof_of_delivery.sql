/*
# Proof of Delivery (POD) System

## Summary
Adds full chain-of-custody tracking to every delivery order. Each delivery now
requires a pickup photo (driver proves they received the correct item) and a
complete delivery proof (recipient signature, delivery photos, GPS location, and
driver notes) before the order can be marked as completed.

## New Table: proof_of_delivery

Stores all POD evidence permanently attached to a delivery order.

### Columns
- `id` — UUID primary key
- `delivery_order_id` — FK to delivery_orders (cascade delete)
- `tenant_id` — tenant isolation FK (auto-filled from session)

**Pickup evidence** (captured when driver picks up the package):
- `pickup_photos` text[] — base64 or URL photos proving driver received correct item
- `pickup_at` timestamptz — timestamp when driver picked up

**Delivery evidence** (captured when driver delivers):
- `recipient_signature` text — base64 canvas data URL of recipient's signature
- `recipient_printed_name` text — recipient's name printed by them
- `delivery_photos` text[] — up to 5 delivery photos (where item was left/handed off)
- `delivered_at` timestamptz — exact delivery timestamp

**Location:**
- `gps_lat`, `gps_lng` numeric — GPS coordinates at time of delivery
- `gps_address` text — reverse-geocoded address or label

**Notes:**
- `driver_notes` text — optional notes from driver
- `confirmation_status` text — confirmed | disputed | failed (default: confirmed)

## Changes to delivery_orders

### New timeline timestamp columns
- `assigned_at` (timestamptz) — when a driver was assigned to the order
- `accepted_at` (timestamptz) — when the driver accepted/confirmed the assignment
- `picked_up_at` (timestamptz) — when the driver picked up the package
- `vehicle_type` (text) — driver's vehicle type at time of assignment

## Security
- RLS enabled on proof_of_delivery.
- authenticated users may only access POD records belonging to their own tenant
  (enforced via current_tenant_id() helper function).
- super_admin can read all records.
- INSERT/UPDATE/DELETE limited to own tenant rows.
- New delivery_orders columns inherit existing table-level RLS.

## Important Notes
1. current_tenant_id() is a SECURITY DEFINER function from the
   multi_tenant_saas_architecture migration — already available.
2. Photos are stored as text[] — base64 data URLs compressed client-side.
3. The proof_of_delivery record is created when pickup photos are captured,
   then updated when delivery proof is completed.
4. UNIQUE constraint on delivery_order_id ensures one POD record per order.
*/

-- ── delivery_orders: add timeline + vehicle columns ───────────────────────────

ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS assigned_at   timestamptz,
  ADD COLUMN IF NOT EXISTS accepted_at   timestamptz,
  ADD COLUMN IF NOT EXISTS picked_up_at  timestamptz,
  ADD COLUMN IF NOT EXISTS vehicle_type  text NOT NULL DEFAULT '';

-- ── proof_of_delivery table ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS proof_of_delivery (
  id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  delivery_order_id      uuid        NOT NULL REFERENCES delivery_orders(id) ON DELETE CASCADE,
  tenant_id              uuid        NOT NULL DEFAULT current_tenant_id()
                                     REFERENCES tenants(id) ON DELETE CASCADE,

  -- Pickup evidence
  pickup_photos          text[]      NOT NULL DEFAULT '{}',
  pickup_at              timestamptz,

  -- Delivery evidence
  recipient_signature    text        NOT NULL DEFAULT '',
  recipient_printed_name text        NOT NULL DEFAULT '',
  delivery_photos        text[]      NOT NULL DEFAULT '{}',
  delivered_at           timestamptz,

  -- Location
  gps_lat                numeric,
  gps_lng                numeric,
  gps_address            text        NOT NULL DEFAULT '',

  -- Notes & status
  driver_notes           text        NOT NULL DEFAULT '',
  confirmation_status    text        NOT NULL DEFAULT 'confirmed'
                                     CHECK (confirmation_status IN ('confirmed', 'disputed', 'failed')),

  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS pod_delivery_order_unique
  ON proof_of_delivery (delivery_order_id);

CREATE INDEX IF NOT EXISTS pod_tenant_idx
  ON proof_of_delivery (tenant_id);

CREATE INDEX IF NOT EXISTS pod_created_idx
  ON proof_of_delivery (tenant_id, created_at DESC);

ALTER TABLE proof_of_delivery ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_pod" ON proof_of_delivery;
CREATE POLICY "select_pod" ON proof_of_delivery FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_pod" ON proof_of_delivery;
CREATE POLICY "insert_pod" ON proof_of_delivery FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_pod" ON proof_of_delivery;
CREATE POLICY "update_pod" ON proof_of_delivery FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_pod" ON proof_of_delivery;
CREATE POLICY "delete_pod" ON proof_of_delivery FOR DELETE
  TO authenticated
  USING (tenant_id = current_tenant_id());
