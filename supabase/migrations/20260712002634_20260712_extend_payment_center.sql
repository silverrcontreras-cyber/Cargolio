/*
# Extend payment_transactions + Create scheduled_payments

## Overview
Extends the existing payment_transactions table with Payment Center fields,
and creates the new scheduled_payments table for future-dated payments.

## Modified Tables

### payment_transactions (existing)
Adds columns needed by the new Payment Center module:
- category: type of transaction (invoice_payment, payroll, reimbursement, vendor_refund, manual, stripe_payment)
- entity_type: vendor, driver, customer, manual
- invoice_number: text reference for the associated invoice
- payment_date: date of the payment (derived from processed_at if missing)
- description: human-readable purpose
- receipt_url: link to generated receipt
- receipt_sent_at: timestamp when receipt was emailed

## New Tables

### scheduled_payments
Future-dated payments waiting to process.
- id, tenant_id, direction, entity_type, entity_name
- amount, payment_method, scheduled_date
- status: scheduled, paused, cancelled, processing, completed
- description, invoice_id, payroll_id
- created_at, updated_at

## Security
- All new policies use DROP IF EXISTS before CREATE for idempotency.
- scheduled_payments gets full RLS with 4 separate policies.
*/

-- ── Add missing columns to payment_transactions ─────────────────────

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='payment_transactions' AND column_name='category') THEN
    ALTER TABLE payment_transactions ADD COLUMN category text CHECK (category IN ('invoice_payment', 'payroll', 'reimbursement', 'vendor_refund', 'manual', 'stripe_payment'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='payment_transactions' AND column_name='entity_type') THEN
    ALTER TABLE payment_transactions ADD COLUMN entity_type text CHECK (entity_type IN ('vendor', 'driver', 'customer', 'manual'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='payment_transactions' AND column_name='invoice_number') THEN
    ALTER TABLE payment_transactions ADD COLUMN invoice_number text;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='payment_transactions' AND column_name='payment_date') THEN
    ALTER TABLE payment_transactions ADD COLUMN payment_date date;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='payment_transactions' AND column_name='description') THEN
    ALTER TABLE payment_transactions ADD COLUMN description text;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='payment_transactions' AND column_name='receipt_url') THEN
    ALTER TABLE payment_transactions ADD COLUMN receipt_url text;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='payment_transactions' AND column_name='receipt_sent_at') THEN
    ALTER TABLE payment_transactions ADD COLUMN receipt_sent_at timestamptz;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='payment_transactions' AND column_name='updated_at') THEN
    ALTER TABLE payment_transactions ADD COLUMN updated_at timestamptz DEFAULT now();
  END IF;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ptx_tenant_direction ON payment_transactions(tenant_id, direction);
CREATE INDEX IF NOT EXISTS idx_ptx_tenant_status   ON payment_transactions(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_ptx_tenant_date     ON payment_transactions(tenant_id, payment_date DESC NULLS LAST);

-- Ensure RLS is on
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;

-- Re-create policies idempotently
DROP POLICY IF EXISTS "tenants_select_payment_transactions" ON payment_transactions;
CREATE POLICY "tenants_select_payment_transactions" ON payment_transactions FOR SELECT
  TO authenticated
  USING (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenants_insert_payment_transactions" ON payment_transactions;
CREATE POLICY "tenants_insert_payment_transactions" ON payment_transactions FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenants_update_payment_transactions" ON payment_transactions;
CREATE POLICY "tenants_update_payment_transactions" ON payment_transactions FOR UPDATE
  TO authenticated
  USING (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenants_delete_payment_transactions" ON payment_transactions;
CREATE POLICY "tenants_delete_payment_transactions" ON payment_transactions FOR DELETE
  TO authenticated
  USING (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));


-- ── scheduled_payments (new table) ──────────────────────────────────

CREATE TABLE IF NOT EXISTS scheduled_payments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid NOT NULL,
  direction       text NOT NULL CHECK (direction IN ('incoming', 'outgoing')),
  entity_type     text CHECK (entity_type IN ('vendor', 'driver', 'customer', 'manual')),
  entity_name     text NOT NULL DEFAULT '',
  amount          numeric(12,2) NOT NULL DEFAULT 0,
  payment_method  text CHECK (payment_method IN ('ach', 'credit_card', 'debit_card', 'check', 'wire', 'manual', 'stripe', 'cash')),
  scheduled_date  date NOT NULL,
  status          text NOT NULL DEFAULT 'scheduled'
                    CHECK (status IN ('scheduled', 'paused', 'cancelled', 'processing', 'completed')),
  description     text,
  invoice_id      uuid,
  payroll_id      uuid,
  created_at      timestamptz DEFAULT now(),
  updated_at      timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sched_tenant_date ON scheduled_payments(tenant_id, scheduled_date);

ALTER TABLE scheduled_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenants_select_scheduled_payments" ON scheduled_payments;
CREATE POLICY "tenants_select_scheduled_payments" ON scheduled_payments FOR SELECT
  TO authenticated
  USING (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenants_insert_scheduled_payments" ON scheduled_payments;
CREATE POLICY "tenants_insert_scheduled_payments" ON scheduled_payments FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenants_update_scheduled_payments" ON scheduled_payments;
CREATE POLICY "tenants_update_scheduled_payments" ON scheduled_payments FOR UPDATE
  TO authenticated
  USING (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()))
  WITH CHECK (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenants_delete_scheduled_payments" ON scheduled_payments;
CREATE POLICY "tenants_delete_scheduled_payments" ON scheduled_payments FOR DELETE
  TO authenticated
  USING (tenant_id IN (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));
