/*
# Rates Module — Vendor Rates, Driver Rates, and Company Default Rates

## Overview
Creates the complete pricing engine for Cargolio. This becomes the single
source of truth for all billing and pay calculations. Invoices use vendor
rates; payroll uses driver rates; company defaults are the fallback.

## Rule Priority
1. Vendor-specific Rate  (vendor_rate_rules)
2. Driver-specific Rate  (driver_rate_rules, optionally vendor-scoped)
3. Company Default Rate  (company_default_rates)

## New Tables

### vendor_rate_profiles
One rate profile per vendor per tenant. Stores contract metadata:
effective_date, expiry_date, optional vendor_ref, and free-text notes.

### vendor_rate_rules
Individual billing rules attached to a vendor profile. rate_type is a text
key (per_mile, per_hour, flat_rate, zone_pricing, per_stop, per_package,
airport_bag, waiting_time, fuel_surcharge, extra_stops, holiday_rate,
after_hours, minimum_charge, custom_contract). Zone data stored in config
JSONB as { zones: [{name, price}] }.

### driver_rate_profiles
One pay profile per driver per tenant. driver_id is an optional text
reference; driver_name is the display key.

### driver_rate_rules
Individual pay rules attached to a driver profile. vendor_name (nullable)
enables vendor-specific overrides. Supports 12 driver pay types.

### company_default_rates
Company-wide defaults, one row per rate_type per tenant (unique constraint).
These are the fallback when no vendor or driver profile matches.

## Security
RLS on all five tables, scoped to authenticated users via tenant_id lookup
from user_profiles (id = auth.uid()). Four separate policies per table.
*/

CREATE OR REPLACE FUNCTION update_rates_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ── vendor_rate_profiles ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vendor_rate_profiles (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  vendor_name    text NOT NULL,
  vendor_ref     text,
  effective_date date,
  expiry_date    date,
  notes          text,
  created_at     timestamptz DEFAULT now(),
  updated_at     timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vrp_tenant ON vendor_rate_profiles(tenant_id);
CREATE INDEX IF NOT EXISTS idx_vrp_name   ON vendor_rate_profiles(tenant_id, vendor_name);

ALTER TABLE vendor_rate_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_vendor_rate_profiles" ON vendor_rate_profiles;
CREATE POLICY "select_vendor_rate_profiles" ON vendor_rate_profiles FOR SELECT TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "insert_vendor_rate_profiles" ON vendor_rate_profiles;
CREATE POLICY "insert_vendor_rate_profiles" ON vendor_rate_profiles FOR INSERT TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "update_vendor_rate_profiles" ON vendor_rate_profiles;
CREATE POLICY "update_vendor_rate_profiles" ON vendor_rate_profiles FOR UPDATE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "delete_vendor_rate_profiles" ON vendor_rate_profiles;
CREATE POLICY "delete_vendor_rate_profiles" ON vendor_rate_profiles FOR DELETE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP TRIGGER IF EXISTS trg_vrp_updated_at ON vendor_rate_profiles;
CREATE TRIGGER trg_vrp_updated_at BEFORE UPDATE ON vendor_rate_profiles
  FOR EACH ROW EXECUTE FUNCTION update_rates_updated_at();

-- ── vendor_rate_rules ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vendor_rate_rules (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  profile_id  uuid NOT NULL REFERENCES vendor_rate_profiles(id) ON DELETE CASCADE,
  rate_type   text NOT NULL,
  enabled     boolean DEFAULT true,
  amount      numeric(14,4) DEFAULT 0,
  unit        text,
  config      jsonb DEFAULT '{}',
  notes       text,
  sort_order  int DEFAULT 0,
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vrr_profile ON vendor_rate_rules(profile_id);
CREATE INDEX IF NOT EXISTS idx_vrr_tenant  ON vendor_rate_rules(tenant_id);

ALTER TABLE vendor_rate_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_vendor_rate_rules" ON vendor_rate_rules;
CREATE POLICY "select_vendor_rate_rules" ON vendor_rate_rules FOR SELECT TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "insert_vendor_rate_rules" ON vendor_rate_rules;
CREATE POLICY "insert_vendor_rate_rules" ON vendor_rate_rules FOR INSERT TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "update_vendor_rate_rules" ON vendor_rate_rules;
CREATE POLICY "update_vendor_rate_rules" ON vendor_rate_rules FOR UPDATE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "delete_vendor_rate_rules" ON vendor_rate_rules;
CREATE POLICY "delete_vendor_rate_rules" ON vendor_rate_rules FOR DELETE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP TRIGGER IF EXISTS trg_vrr_updated_at ON vendor_rate_rules;
CREATE TRIGGER trg_vrr_updated_at BEFORE UPDATE ON vendor_rate_rules
  FOR EACH ROW EXECUTE FUNCTION update_rates_updated_at();

-- ── driver_rate_profiles ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS driver_rate_profiles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  driver_id    text,
  driver_name  text NOT NULL,
  notes        text,
  created_at   timestamptz DEFAULT now(),
  updated_at   timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_drp_tenant ON driver_rate_profiles(tenant_id);
CREATE INDEX IF NOT EXISTS idx_drp_name   ON driver_rate_profiles(tenant_id, driver_name);

ALTER TABLE driver_rate_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_driver_rate_profiles" ON driver_rate_profiles;
CREATE POLICY "select_driver_rate_profiles" ON driver_rate_profiles FOR SELECT TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "insert_driver_rate_profiles" ON driver_rate_profiles;
CREATE POLICY "insert_driver_rate_profiles" ON driver_rate_profiles FOR INSERT TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "update_driver_rate_profiles" ON driver_rate_profiles;
CREATE POLICY "update_driver_rate_profiles" ON driver_rate_profiles FOR UPDATE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "delete_driver_rate_profiles" ON driver_rate_profiles;
CREATE POLICY "delete_driver_rate_profiles" ON driver_rate_profiles FOR DELETE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP TRIGGER IF EXISTS trg_drp_updated_at ON driver_rate_profiles;
CREATE TRIGGER trg_drp_updated_at BEFORE UPDATE ON driver_rate_profiles
  FOR EACH ROW EXECUTE FUNCTION update_rates_updated_at();

-- ── driver_rate_rules ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS driver_rate_rules (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  profile_id   uuid NOT NULL REFERENCES driver_rate_profiles(id) ON DELETE CASCADE,
  vendor_name  text,
  rate_type    text NOT NULL,
  enabled      boolean DEFAULT true,
  amount       numeric(14,4) DEFAULT 0,
  unit         text,
  config       jsonb DEFAULT '{}',
  notes        text,
  sort_order   int DEFAULT 0,
  created_at   timestamptz DEFAULT now(),
  updated_at   timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_drr_profile ON driver_rate_rules(profile_id);
CREATE INDEX IF NOT EXISTS idx_drr_tenant  ON driver_rate_rules(tenant_id);
CREATE INDEX IF NOT EXISTS idx_drr_vendor  ON driver_rate_rules(tenant_id, vendor_name);

ALTER TABLE driver_rate_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_driver_rate_rules" ON driver_rate_rules;
CREATE POLICY "select_driver_rate_rules" ON driver_rate_rules FOR SELECT TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "insert_driver_rate_rules" ON driver_rate_rules;
CREATE POLICY "insert_driver_rate_rules" ON driver_rate_rules FOR INSERT TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "update_driver_rate_rules" ON driver_rate_rules;
CREATE POLICY "update_driver_rate_rules" ON driver_rate_rules FOR UPDATE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "delete_driver_rate_rules" ON driver_rate_rules;
CREATE POLICY "delete_driver_rate_rules" ON driver_rate_rules FOR DELETE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP TRIGGER IF EXISTS trg_drr_updated_at ON driver_rate_rules;
CREATE TRIGGER trg_drr_updated_at BEFORE UPDATE ON driver_rate_rules
  FOR EACH ROW EXECUTE FUNCTION update_rates_updated_at();

-- ── company_default_rates ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS company_default_rates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  rate_type  text NOT NULL,
  enabled    boolean DEFAULT false,
  amount     numeric(14,4) DEFAULT 0,
  unit       text,
  config     jsonb DEFAULT '{}',
  notes      text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE (tenant_id, rate_type)
);

CREATE INDEX IF NOT EXISTS idx_cdr_tenant ON company_default_rates(tenant_id);

ALTER TABLE company_default_rates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_company_default_rates" ON company_default_rates;
CREATE POLICY "select_company_default_rates" ON company_default_rates FOR SELECT TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "insert_company_default_rates" ON company_default_rates;
CREATE POLICY "insert_company_default_rates" ON company_default_rates FOR INSERT TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "update_company_default_rates" ON company_default_rates;
CREATE POLICY "update_company_default_rates" ON company_default_rates FOR UPDATE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP POLICY IF EXISTS "delete_company_default_rates" ON company_default_rates;
CREATE POLICY "delete_company_default_rates" ON company_default_rates FOR DELETE TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid() LIMIT 1));

DROP TRIGGER IF EXISTS trg_cdr_updated_at ON company_default_rates;
CREATE TRIGGER trg_cdr_updated_at BEFORE UPDATE ON company_default_rates
  FOR EACH ROW EXECUTE FUNCTION update_rates_updated_at();
