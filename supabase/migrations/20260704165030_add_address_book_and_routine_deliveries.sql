/*
# Address Book and Routine Deliveries

## Summary
Adds two new tables to support the Create Delivery redesign:

1. **address_book** — Stores saved contacts (vendors, recipients, general addresses).
   Used for autofill/autocomplete when creating deliveries.
   
2. **routine_deliveries** — Stores recurring delivery templates that automatically
   generate scheduled delivery orders on defined patterns (daily, weekly, monthly, custom).

## New Tables

### address_book
- `id` (uuid, PK)
- `tenant_id` (uuid, FK → tenants, cascade delete)
- `type` ('vendor' | 'recipient' | 'general') — contact category
- `company_name` (text) — company or vendor name
- `contact_name` (text) — person's name
- `phone` (text)
- `email` (text)
- `address` (text) — full street address
- `notes` (text) — internal notes about this contact
- `is_favorite` (boolean, default false) — pinned/favorite contacts
- `created_at`, `updated_at` (timestamptz)

### routine_deliveries
- `id` (uuid, PK)
- `tenant_id` (uuid, FK → tenants, cascade delete)
- `name` (text) — display name for the routine
- `frequency` ('daily' | 'weekly' | 'monthly' | 'custom')
- `days_of_week` (integer[], nullable) — 0=Sun…6=Sat, used for weekly/custom
- `start_date` (date) — first occurrence date
- `end_date` (date, nullable) — last occurrence, null = no end
- `pickup_time` (time) — what time orders are ready for pickup
- `order_template` (jsonb) — snapshot of the delivery fields to repeat
- `is_active` (boolean, default true)
- `last_generated_at` (timestamptz) — tracks when we last generated orders
- `created_at`, `updated_at` (timestamptz)

### delivery_orders (modify)
- Add `routine_delivery_id` (uuid, nullable FK → routine_deliveries) so generated
  orders are linked back to their routine template.
- Add `po_reference` (text) — PO / Reference number field requested in UI.

## Security
- RLS enabled on both new tables.
- Policies scoped to authenticated users within their tenant via `current_tenant_id()`.
*/

-- ── address_book ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS address_book (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  type          text NOT NULL DEFAULT 'general' CHECK (type IN ('vendor', 'recipient', 'general')),
  company_name  text NOT NULL DEFAULT '',
  contact_name  text NOT NULL DEFAULT '',
  phone         text NOT NULL DEFAULT '',
  email         text NOT NULL DEFAULT '',
  address       text NOT NULL DEFAULT '',
  notes         text NOT NULL DEFAULT '',
  is_favorite   boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE address_book ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_address_book_tenant ON address_book (tenant_id);
CREATE INDEX IF NOT EXISTS idx_address_book_type   ON address_book (tenant_id, type);

DROP POLICY IF EXISTS "select_address_book" ON address_book;
CREATE POLICY "select_address_book" ON address_book FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_address_book" ON address_book;
CREATE POLICY "insert_address_book" ON address_book FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_address_book" ON address_book;
CREATE POLICY "update_address_book" ON address_book FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_address_book" ON address_book;
CREATE POLICY "delete_address_book" ON address_book FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── routine_deliveries ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS routine_deliveries (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  name                text NOT NULL DEFAULT '',
  frequency           text NOT NULL DEFAULT 'weekly' CHECK (frequency IN ('daily', 'weekly', 'monthly', 'custom')),
  days_of_week        integer[],
  start_date          date NOT NULL,
  end_date            date,
  pickup_time         time NOT NULL DEFAULT '09:00:00',
  order_template      jsonb NOT NULL DEFAULT '{}',
  is_active           boolean NOT NULL DEFAULT true,
  last_generated_at   timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE routine_deliveries ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_routine_deliveries_tenant ON routine_deliveries (tenant_id);

DROP POLICY IF EXISTS "select_routine_deliveries" ON routine_deliveries;
CREATE POLICY "select_routine_deliveries" ON routine_deliveries FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_routine_deliveries" ON routine_deliveries;
CREATE POLICY "insert_routine_deliveries" ON routine_deliveries FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_routine_deliveries" ON routine_deliveries;
CREATE POLICY "update_routine_deliveries" ON routine_deliveries FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_routine_deliveries" ON routine_deliveries;
CREATE POLICY "delete_routine_deliveries" ON routine_deliveries FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── delivery_orders: add routine link + PO reference ─────────────────────────

ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS routine_delivery_id uuid REFERENCES routine_deliveries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS po_reference         text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_delivery_orders_routine
  ON delivery_orders (routine_delivery_id)
  WHERE routine_delivery_id IS NOT NULL;
