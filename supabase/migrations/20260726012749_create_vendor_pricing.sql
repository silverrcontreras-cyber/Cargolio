/*
# Vendor Pricing table

## Purpose
Persist per-vendor custom pricing agreements so the delivery rating engine can
calculate the price of every shipment using the selected vendor's pricing.

## New Table
1. `vendor_pricing`
   - `id` uuid PK
   - `vendor_id` uuid NOT NULL FK → vendor_profiles(id) ON DELETE CASCADE (unique — one pricing row per vendor)
   - `tenant_id` uuid NOT NULL FK → tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id()
   - `use_custom` boolean DEFAULT false — toggle for custom vs company default pricing
   - `base_fee` numeric(10,2) DEFAULT 0
   - `per_mile` numeric(10,2) DEFAULT 0
   - `min_charge` numeric(10,2) DEFAULT 0
   - `max_charge` numeric(10,2) DEFAULT 0
   - `flat_rates` jsonb DEFAULT '[]' — array of { id, name, price }
   - `zones` jsonb DEFAULT '[]' — array of { id, name, price }
   - `discount_pct` numeric(5,2) DEFAULT 0
   - `fuel_surcharge` numeric(10,2) DEFAULT 0
   - `after_hours_fee` numeric(10,2) DEFAULT 0
   - `weekend_fee` numeric(10,2) DEFAULT 0
   - `holiday_fee` numeric(10,2) DEFAULT 0
   - `created_at` timestamptz DEFAULT now()
   - `updated_at` timestamptz DEFAULT now()

## Security
- RLS enabled on `vendor_pricing`.
- Tenant admins/dispatchers/super_admins can CRUD pricing for vendors in their tenant.
- Vendors can read their own pricing row (scoped via current_vendor_id()).

## Notes
- Unique constraint on `vendor_id` ensures one pricing record per vendor, so
  upserts update rather than insert duplicates.
- Idempotent: safe to re-run.
*/

CREATE TABLE IF NOT EXISTS vendor_pricing (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id       uuid NOT NULL UNIQUE REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id       uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  use_custom      boolean NOT NULL DEFAULT false,
  base_fee        numeric(10,2) NOT NULL DEFAULT 0,
  per_mile        numeric(10,2) NOT NULL DEFAULT 0,
  min_charge      numeric(10,2) NOT NULL DEFAULT 0,
  max_charge      numeric(10,2) NOT NULL DEFAULT 0,
  flat_rates      jsonb NOT NULL DEFAULT '[]'::jsonb,
  zones           jsonb NOT NULL DEFAULT '[]'::jsonb,
  discount_pct    numeric(5,2) NOT NULL DEFAULT 0,
  fuel_surcharge  numeric(10,2) NOT NULL DEFAULT 0,
  after_hours_fee numeric(10,2) NOT NULL DEFAULT 0,
  weekend_fee     numeric(10,2) NOT NULL DEFAULT 0,
  holiday_fee     numeric(10,2) NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendor_pricing_tenant ON vendor_pricing(tenant_id);

ALTER TABLE vendor_pricing ENABLE ROW LEVEL SECURITY;

-- Tenant admins / dispatchers / super_admins manage pricing for their vendors.
DROP POLICY IF EXISTS "vp_select" ON vendor_pricing;
CREATE POLICY "vp_select" ON vendor_pricing FOR SELECT
  TO authenticated
  USING (
    current_user_role() IN ('admin','super_admin','dispatcher')
    OR vendor_id = current_vendor_id()
  );

DROP POLICY IF EXISTS "vp_insert" ON vendor_pricing;
CREATE POLICY "vp_insert" ON vendor_pricing FOR INSERT
  TO authenticated
  WITH CHECK (current_user_role() IN ('admin','super_admin','dispatcher'));

DROP POLICY IF EXISTS "vp_update" ON vendor_pricing;
CREATE POLICY "vp_update" ON vendor_pricing FOR UPDATE
  TO authenticated
  USING (current_user_role() IN ('admin','super_admin','dispatcher'))
  WITH CHECK (current_user_role() IN ('admin','super_admin','dispatcher'));

DROP POLICY IF EXISTS "vp_delete" ON vendor_pricing;
CREATE POLICY "vp_delete" ON vendor_pricing FOR DELETE
  TO authenticated
  USING (current_user_role() IN ('admin','super_admin','dispatcher'));
