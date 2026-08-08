/*
# Extend invoices into full Invoice & Billing Center

## Summary
The existing `invoices` table is extended with new columns to support
multi-type invoicing (customer, payroll, vendor, expense, estimate).
Four new tables are added: line_items, payments, recurring_invoices,
and items_catalog.

## Changes to existing `invoices` table
New columns added (all with IF NOT EXISTS, no data loss):
- type, reference_number, entity_type, entity_id, entity_name, entity_email
- entity_address, company_name, company_address, service_date, issue_date
- tax_rate, discount_amount, amount_paid, balance_due
- payment_terms, payment_method, source_ref, recurring_id

## New Tables
- invoice_line_items: line items for each invoice
- invoice_payments: partial payment records
- recurring_invoices: auto-generate invoice schedules
- invoice_items_catalog: billable services catalog

## Security
RLS enabled on all new tables with per-verb tenant-scoped policies.
*/

-- ── Extend existing invoices table ────────────────────────────────────────────

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS reference_number   text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS inv_type           text NOT NULL DEFAULT 'customer';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS entity_type        text NOT NULL DEFAULT 'customer';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS entity_id          text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS entity_name        text NOT NULL DEFAULT '';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS entity_email       text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS entity_address     text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS company_name       text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS company_address    text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS service_date       date;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS issue_date         date NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_rate           numeric(5,2)  NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS discount_amount    numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount_paid        numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS balance_due        numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_terms      text DEFAULT 'net_30';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_method     text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS source_ref         text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS recurring_id       uuid;

-- Backfill entity_name from customer_name where it was set
UPDATE invoices SET entity_name = customer_name
  WHERE entity_name = '' AND customer_name IS NOT NULL AND customer_name <> '';

-- ── invoice_line_items ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS invoice_line_items (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id  uuid          NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  tenant_id   uuid          NOT NULL DEFAULT current_tenant_id(),
  description text          NOT NULL,
  quantity    numeric(10,2) NOT NULL DEFAULT 1,
  unit_price  numeric(14,2) NOT NULL DEFAULT 0,
  total       numeric(14,2) NOT NULL DEFAULT 0,
  item_code   text,
  sort_order  int           NOT NULL DEFAULT 0,
  created_at  timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE invoice_line_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_invoice_line_items" ON invoice_line_items;
CREATE POLICY "tenant_select_invoice_line_items" ON invoice_line_items FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_insert_invoice_line_items" ON invoice_line_items;
CREATE POLICY "tenant_insert_invoice_line_items" ON invoice_line_items FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_update_invoice_line_items" ON invoice_line_items;
CREATE POLICY "tenant_update_invoice_line_items" ON invoice_line_items FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_delete_invoice_line_items" ON invoice_line_items;
CREATE POLICY "tenant_delete_invoice_line_items" ON invoice_line_items FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── invoice_payments ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS invoice_payments (
  id               uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id       uuid          NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  tenant_id        uuid          NOT NULL DEFAULT current_tenant_id(),
  amount           numeric(14,2) NOT NULL,
  payment_date     date          NOT NULL DEFAULT CURRENT_DATE,
  payment_method   text          NOT NULL DEFAULT 'manual',
  reference_number text,
  notes            text,
  created_at       timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE invoice_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_invoice_payments" ON invoice_payments;
CREATE POLICY "tenant_select_invoice_payments" ON invoice_payments FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_insert_invoice_payments" ON invoice_payments;
CREATE POLICY "tenant_insert_invoice_payments" ON invoice_payments FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_update_invoice_payments" ON invoice_payments;
CREATE POLICY "tenant_update_invoice_payments" ON invoice_payments FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_delete_invoice_payments" ON invoice_payments;
CREATE POLICY "tenant_delete_invoice_payments" ON invoice_payments FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── recurring_invoices ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS recurring_invoices (
  id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid          NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  name            text          NOT NULL,
  entity_name     text          NOT NULL,
  entity_email    text,
  entity_type     text          NOT NULL DEFAULT 'customer',
  entity_id       text,
  frequency       text          NOT NULL DEFAULT 'monthly',
  start_date      date          NOT NULL DEFAULT CURRENT_DATE,
  end_date        date,
  next_run_date   date,
  last_run_date   date,
  total           numeric(14,2) NOT NULL DEFAULT 0,
  auto_action     text          NOT NULL DEFAULT 'generate',
  payment_method  text          NOT NULL DEFAULT 'manual',
  status          text          NOT NULL DEFAULT 'active',
  template_data   jsonb,
  created_at      timestamptz   NOT NULL DEFAULT now(),
  updated_at      timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE recurring_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_recurring_invoices" ON recurring_invoices;
CREATE POLICY "tenant_select_recurring_invoices" ON recurring_invoices FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_insert_recurring_invoices" ON recurring_invoices;
CREATE POLICY "tenant_insert_recurring_invoices" ON recurring_invoices FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_update_recurring_invoices" ON recurring_invoices;
CREATE POLICY "tenant_update_recurring_invoices" ON recurring_invoices FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_delete_recurring_invoices" ON recurring_invoices;
CREATE POLICY "tenant_delete_recurring_invoices" ON recurring_invoices FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── invoice_items_catalog ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS invoice_items_catalog (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid          NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  name        text          NOT NULL,
  description text,
  code        text,
  unit_price  numeric(14,2) NOT NULL DEFAULT 0,
  category    text,
  taxable     boolean       NOT NULL DEFAULT true,
  active      boolean       NOT NULL DEFAULT true,
  created_at  timestamptz   NOT NULL DEFAULT now(),
  updated_at  timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE invoice_items_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_invoice_items_catalog" ON invoice_items_catalog;
CREATE POLICY "tenant_select_invoice_items_catalog" ON invoice_items_catalog FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_insert_invoice_items_catalog" ON invoice_items_catalog;
CREATE POLICY "tenant_insert_invoice_items_catalog" ON invoice_items_catalog FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_update_invoice_items_catalog" ON invoice_items_catalog;
CREATE POLICY "tenant_update_invoice_items_catalog" ON invoice_items_catalog FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_delete_invoice_items_catalog" ON invoice_items_catalog;
CREATE POLICY "tenant_delete_invoice_items_catalog" ON invoice_items_catalog FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── indexes ───────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_invoices_tenant_status   ON invoices(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_tenant_type     ON invoices(tenant_id, inv_type);
CREATE INDEX IF NOT EXISTS idx_invoices_tenant_due      ON invoices(tenant_id, due_date);
CREATE INDEX IF NOT EXISTS idx_inv_line_invoice         ON invoice_line_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_inv_pay_invoice          ON invoice_payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_recur_tenant_status      ON recurring_invoices(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_catalog_tenant_active    ON invoice_items_catalog(tenant_id, active);
