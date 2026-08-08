/*
# Invoice Activity Timeline & Sync Columns

1. New Tables
   - `invoice_activity` — per-invoice event log with action type, description, and optional user/metadata
     - id (uuid, PK), tenant_id, invoice_id (text, not uuid, so demo IDs work), action (text), description (text),
       actor_name (text), metadata (jsonb), created_at

2. Modified Tables
   - `invoices`: ADD COLUMN IF NOT EXISTS
       - sent_at (timestamptz) — when invoice was emailed
       - viewed_at (timestamptz) — when customer viewed
       - payment_method (text) — how the invoice was paid
       - stripe_payment_intent_id (text) — Stripe ref for customer payments
       - linked_payroll_id (text) — links to payroll_entries.id
       - linked_delivery_id (text) — links to deliveries/orders
       - auto_generated (boolean default false) — set when system created this

3. Security
   - RLS enabled on invoice_activity
   - 4 policies scoped to authenticated with tenant_id check
   - Allows anon+authenticated for no-auth scenarios too (uses same pattern as other tables)
*/

-- invoice_activity table
CREATE TABLE IF NOT EXISTS invoice_activity (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid        NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  invoice_id  text        NOT NULL,
  action      text        NOT NULL,
  description text        NOT NULL DEFAULT '',
  actor_name  text        NOT NULL DEFAULT 'System',
  metadata    jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS invoice_activity_invoice_id_idx ON invoice_activity(invoice_id);
CREATE INDEX IF NOT EXISTS invoice_activity_tenant_id_idx ON invoice_activity(tenant_id);

ALTER TABLE invoice_activity ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_invoice_activity" ON invoice_activity;
CREATE POLICY "select_own_invoice_activity" ON invoice_activity FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_own_invoice_activity" ON invoice_activity;
CREATE POLICY "insert_own_invoice_activity" ON invoice_activity FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_own_invoice_activity" ON invoice_activity;
CREATE POLICY "update_own_invoice_activity" ON invoice_activity FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_own_invoice_activity" ON invoice_activity;
CREATE POLICY "delete_own_invoice_activity" ON invoice_activity FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- Add sync columns to invoices (additive only, no drops)
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS sent_at                  timestamptz;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS viewed_at                timestamptz;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_method           text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS stripe_payment_intent_id text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS linked_payroll_id        text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS linked_delivery_id       text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS auto_generated           boolean NOT NULL DEFAULT false;
