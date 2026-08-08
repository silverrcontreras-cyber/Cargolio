/*
# Invoice Builder Enhancements — Smart Billing

## Purpose
Extend the Cargolio Invoice Builder with:
1. Invoice status tracking on delivery orders (prevents duplicate billing)
2. Default company info storage (auto-populate "From" section)
3. Reusable billing items with configurable pricing methods

## Changes

### 1. Modified Table: `delivery_orders`
- Added `invoice_status` column (text, default 'not_invoiced')
  - Values: 'not_invoiced', 'draft_invoice', 'invoiced', 'paid'
  - Tracks whether a delivery has already been billed
- Added `invoice_id` column (uuid, nullable) — FK to invoices(id)
  - Links the delivery to its invoice for quick lookup

### 2. New Table: `default_company_info`
- Stores the default "From" company information per tenant
- Fields: logo_url, company_name, company_address, from_email, from_phone
- One row per tenant (unique tenant_id)
- Used to auto-populate the From section on new invoices

### 3. Modified Table: `invoice_items_catalog`
- Added `pricing_method` column (text, default 'flat_rate')
  - Values: 'flat_rate', 'base_plus_miles', 'per_mile', 'zone_rate', 'manual'
- Added `base_rate` column (numeric, default 0) — base fee for base+miles pricing
- Added `per_mile_rate` column (numeric, default 0) — per-mile charge
- Added `zone_rate` column (numeric, default 0) — flat zone-based rate
- Added `default_quantity` column (numeric, default 1) — default qty for the item

### 4. Security
- RLS enabled on `default_company_info` with tenant-scoped CRUD policies
  using the existing `current_tenant_id()` helper function
- Existing `invoice_items_catalog` policies already cover the new columns
- `delivery_orders` existing RLS policies cover new columns

## Important Notes
- All changes are additive — no data loss, no column removal
- Existing invoice functionality remains fully intact
- The `invoice_status` column defaults to 'not_invoiced' so existing deliveries
  are treated as unbilled until explicitly invoiced
*/

-- ── 1. Add invoice_status + invoice_id to delivery_orders ──────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'invoice_status'
  ) THEN
    ALTER TABLE delivery_orders
      ADD COLUMN invoice_status text NOT NULL DEFAULT 'not_invoiced'
      CHECK (invoice_status IN ('not_invoiced', 'draft_invoice', 'invoiced', 'paid'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'invoice_id'
  ) THEN
    ALTER TABLE delivery_orders
      ADD COLUMN invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ── 2. Create default_company_info table ────────────────────────────────

CREATE TABLE IF NOT EXISTS default_company_info (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  logo_url text DEFAULT '',
  company_name text DEFAULT '',
  company_address text DEFAULT '',
  from_email text DEFAULT '',
  from_phone text DEFAULT '',
  updated_at timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  UNIQUE (tenant_id)
);

ALTER TABLE default_company_info ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_default_company_info" ON default_company_info;
CREATE POLICY "select_default_company_info" ON default_company_info
  FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_default_company_info" ON default_company_info;
CREATE POLICY "insert_default_company_info" ON default_company_info
  FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_default_company_info" ON default_company_info;
CREATE POLICY "update_default_company_info" ON default_company_info
  FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_default_company_info" ON default_company_info;
CREATE POLICY "delete_default_company_info" ON default_company_info
  FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── 3. Extend invoice_items_catalog with pricing method support ──────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'invoice_items_catalog' AND column_name = 'pricing_method'
  ) THEN
    ALTER TABLE invoice_items_catalog
      ADD COLUMN pricing_method text NOT NULL DEFAULT 'flat_rate'
      CHECK (pricing_method IN ('flat_rate', 'base_plus_miles', 'per_mile', 'zone_rate', 'manual'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'invoice_items_catalog' AND column_name = 'base_rate'
  ) THEN
    ALTER TABLE invoice_items_catalog
      ADD COLUMN base_rate numeric(14,2) DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'invoice_items_catalog' AND column_name = 'per_mile_rate'
  ) THEN
    ALTER TABLE invoice_items_catalog
      ADD COLUMN per_mile_rate numeric(14,2) DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'invoice_items_catalog' AND column_name = 'zone_rate'
  ) THEN
    ALTER TABLE invoice_items_catalog
      ADD COLUMN zone_rate numeric(14,2) DEFAULT 0;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'invoice_items_catalog' AND column_name = 'default_quantity'
  ) THEN
    ALTER TABLE invoice_items_catalog
      ADD COLUMN default_quantity numeric(10,2) DEFAULT 1;
  END IF;
END $$;

-- ── Indexes for invoice_status lookups ───────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_delivery_orders_invoice_status
  ON delivery_orders (invoice_status) WHERE invoice_status != 'not_invoiced';

CREATE INDEX IF NOT EXISTS idx_delivery_orders_invoice_id
  ON delivery_orders (invoice_id) WHERE invoice_id IS NOT NULL;
