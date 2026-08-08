/*
# Driver Payroll System

Adds full payroll management for the Driver Pay module.

1. New Tables
  - `payroll_periods` — pay period definitions (weekly, bi-weekly, etc.)
  - `payroll_entries` — one row per driver per pay period; holds gross, tips, bonuses, adjustments, status
  - `payroll_delivery_items` — each delivery line item under a payroll entry
  - `pay_rules` — company-level pay rule config (method + JSON config blob)
  - `payment_history` — completed/recorded payment transactions
  - `payroll_settings` — schedule, auto-pay, reminder config

2. Security
  - RLS enabled on all tables, scoped to current_tenant_id()
  - super_admin bypass via service role (no additional policy needed)

3. Important Notes
  - payroll_entries.status CHECK: draft | ready | processing | paid | failed | voided
  - payment_history.method CHECK: direct_deposit | ach | stripe | manual | check | cash
*/

-- ── pay_rules ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS pay_rules (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  method      text NOT NULL DEFAULT 'per_delivery',
  config      jsonb NOT NULL DEFAULT '{}',
  updated_at  timestamptz DEFAULT now(),
  created_at  timestamptz DEFAULT now()
);

ALTER TABLE pay_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_pay_rules" ON pay_rules;
CREATE POLICY "select_pay_rules" ON pay_rules FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_pay_rules" ON pay_rules;
CREATE POLICY "insert_pay_rules" ON pay_rules FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_pay_rules" ON pay_rules;
CREATE POLICY "update_pay_rules" ON pay_rules FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_pay_rules" ON pay_rules;
CREATE POLICY "delete_pay_rules" ON pay_rules FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── payroll_settings ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS payroll_settings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  schedule            text NOT NULL DEFAULT 'weekly',   -- weekly | biweekly | semimonthly | monthly | custom
  pay_day             text NOT NULL DEFAULT 'friday',
  auto_pay_enabled    boolean NOT NULL DEFAULT false,
  payment_method      text NOT NULL DEFAULT 'manual',
  reminder_days_before int NOT NULL DEFAULT 2,
  next_payroll_date   date,
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);

ALTER TABLE payroll_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_payroll_settings" ON payroll_settings;
CREATE POLICY "select_payroll_settings" ON payroll_settings FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_payroll_settings" ON payroll_settings;
CREATE POLICY "insert_payroll_settings" ON payroll_settings FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_payroll_settings" ON payroll_settings;
CREATE POLICY "update_payroll_settings" ON payroll_settings FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

-- ── payroll_periods ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS payroll_periods (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  period_start  date NOT NULL,
  period_end    date NOT NULL,
  pay_date      date,
  status        text NOT NULL DEFAULT 'open' CHECK (status IN ('open','processing','paid','voided')),
  total_gross   numeric(14,2) NOT NULL DEFAULT 0,
  created_at    timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payroll_periods_tenant_idx ON payroll_periods(tenant_id);
CREATE INDEX IF NOT EXISTS payroll_periods_status_idx ON payroll_periods(tenant_id, status);

ALTER TABLE payroll_periods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_payroll_periods" ON payroll_periods;
CREATE POLICY "select_payroll_periods" ON payroll_periods FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_payroll_periods" ON payroll_periods;
CREATE POLICY "insert_payroll_periods" ON payroll_periods FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_payroll_periods" ON payroll_periods;
CREATE POLICY "update_payroll_periods" ON payroll_periods FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_payroll_periods" ON payroll_periods;
CREATE POLICY "delete_payroll_periods" ON payroll_periods FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── payroll_entries ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS payroll_entries (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  period_id         uuid REFERENCES payroll_periods(id) ON DELETE CASCADE,
  driver_id         text NOT NULL,
  driver_name       text NOT NULL,
  driver_email      text,
  pay_period_label  text NOT NULL,
  period_start      date NOT NULL,
  period_end        date NOT NULL,
  pay_method        text NOT NULL DEFAULT 'per_delivery',
  total_deliveries  int NOT NULL DEFAULT 0,
  total_miles       numeric(10,2) NOT NULL DEFAULT 0,
  delivery_earnings numeric(14,2) NOT NULL DEFAULT 0,
  tips              numeric(14,2) NOT NULL DEFAULT 0,
  bonuses           numeric(14,2) NOT NULL DEFAULT 0,
  adjustments       numeric(14,2) NOT NULL DEFAULT 0,
  gross_pay         numeric(14,2) NOT NULL DEFAULT 0,
  payment_method    text NOT NULL DEFAULT 'manual',
  status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','ready','processing','paid','failed','voided')),
  paid_at           timestamptz,
  payroll_number    text,
  invoice_number    text,
  notes             text,
  created_at        timestamptz DEFAULT now(),
  updated_at        timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payroll_entries_tenant_idx   ON payroll_entries(tenant_id);
CREATE INDEX IF NOT EXISTS payroll_entries_period_idx   ON payroll_entries(period_id);
CREATE INDEX IF NOT EXISTS payroll_entries_driver_idx   ON payroll_entries(tenant_id, driver_id);
CREATE INDEX IF NOT EXISTS payroll_entries_status_idx   ON payroll_entries(tenant_id, status);

ALTER TABLE payroll_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_payroll_entries" ON payroll_entries;
CREATE POLICY "select_payroll_entries" ON payroll_entries FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_payroll_entries" ON payroll_entries;
CREATE POLICY "insert_payroll_entries" ON payroll_entries FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_payroll_entries" ON payroll_entries;
CREATE POLICY "update_payroll_entries" ON payroll_entries FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_payroll_entries" ON payroll_entries;
CREATE POLICY "delete_payroll_entries" ON payroll_entries FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── payroll_delivery_items ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS payroll_delivery_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  entry_id         uuid NOT NULL REFERENCES payroll_entries(id) ON DELETE CASCADE,
  order_number     text NOT NULL,
  customer_name    text,
  pickup_address   text,
  delivery_address text,
  service_type     text,
  distance_miles   numeric(8,2) DEFAULT 0,
  completed_at     timestamptz,
  amount_earned    numeric(14,2) NOT NULL DEFAULT 0,
  tip              numeric(14,2) NOT NULL DEFAULT 0,
  created_at       timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payroll_items_entry_idx  ON payroll_delivery_items(entry_id);
CREATE INDEX IF NOT EXISTS payroll_items_tenant_idx ON payroll_delivery_items(tenant_id);

ALTER TABLE payroll_delivery_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_payroll_items" ON payroll_delivery_items;
CREATE POLICY "select_payroll_items" ON payroll_delivery_items FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_payroll_items" ON payroll_delivery_items;
CREATE POLICY "insert_payroll_items" ON payroll_delivery_items FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_payroll_items" ON payroll_delivery_items;
CREATE POLICY "update_payroll_items" ON payroll_delivery_items FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_payroll_items" ON payroll_delivery_items;
CREATE POLICY "delete_payroll_items" ON payroll_delivery_items FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── payment_history ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS payment_history (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE DEFAULT current_tenant_id(),
  entry_id         uuid REFERENCES payroll_entries(id) ON DELETE SET NULL,
  driver_id        text NOT NULL,
  driver_name      text NOT NULL,
  amount           numeric(14,2) NOT NULL,
  method           text NOT NULL DEFAULT 'manual' CHECK (method IN ('direct_deposit','ach','stripe','manual','check','cash')),
  reference_number text,
  status           text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed','pending','failed','refunded')),
  pay_period_label text,
  paid_at          timestamptz DEFAULT now(),
  created_at       timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payment_history_tenant_idx ON payment_history(tenant_id);
CREATE INDEX IF NOT EXISTS payment_history_driver_idx ON payment_history(tenant_id, driver_id);

ALTER TABLE payment_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_payment_history" ON payment_history;
CREATE POLICY "select_payment_history" ON payment_history FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_payment_history" ON payment_history;
CREATE POLICY "insert_payment_history" ON payment_history FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_payment_history" ON payment_history;
CREATE POLICY "update_payment_history" ON payment_history FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_payment_history" ON payment_history;
CREATE POLICY "delete_payment_history" ON payment_history FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id());
