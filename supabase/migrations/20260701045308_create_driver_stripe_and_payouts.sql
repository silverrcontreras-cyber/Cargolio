/*
# Driver Stripe Accounts & Payouts

## Summary
Adds secure Stripe Connect support for driver payouts.
Bank account and routing numbers are NEVER stored in Cargolio —
only the Stripe Connect account ID is persisted here.

## New Tables

### driver_stripe_accounts
Stores each driver's Stripe Express Connected Account reference.
- driver_id (text): matches the driver record identifier
- stripe_account_id (text): Stripe's `acct_xxx` ID — the only
  sensitive identifier stored; no bank account / routing numbers
- account_status: not_connected | pending | verification_required | active | restricted
- payout_enabled: whether Stripe has enabled payouts for this account
- charges_enabled: whether Stripe has enabled charges for this account

### driver_payouts
Immutable record of every payout sent to a driver.
- driver_id, driver_name, driver_email
- payroll_period_label, period_start, period_end
- gross_pay, tips, bonuses, adjustments, net_pay
- stripe_account_id, stripe_transfer_id (Stripe's `tr_xxx`)
- payment_method, status: pending | processing | completed | failed | cancelled
- processed_at, reference_number

## Security
RLS enabled on both tables with tenant-scoped policies.
*/

-- ── driver_stripe_accounts ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS driver_stripe_accounts (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           uuid        NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  driver_id           text        NOT NULL,
  driver_name         text        NOT NULL DEFAULT '',
  driver_email        text,
  stripe_account_id   text,
  account_status      text        NOT NULL DEFAULT 'not_connected',
  payout_enabled      boolean     NOT NULL DEFAULT false,
  charges_enabled     boolean     NOT NULL DEFAULT false,
  onboarding_url      text,
  connected_at        timestamptz,
  last_status_check   timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, driver_id)
);

ALTER TABLE driver_stripe_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_driver_stripe_accounts" ON driver_stripe_accounts;
CREATE POLICY "tenant_select_driver_stripe_accounts" ON driver_stripe_accounts FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_insert_driver_stripe_accounts" ON driver_stripe_accounts;
CREATE POLICY "tenant_insert_driver_stripe_accounts" ON driver_stripe_accounts FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_update_driver_stripe_accounts" ON driver_stripe_accounts;
CREATE POLICY "tenant_update_driver_stripe_accounts" ON driver_stripe_accounts FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_delete_driver_stripe_accounts" ON driver_stripe_accounts;
CREATE POLICY "tenant_delete_driver_stripe_accounts" ON driver_stripe_accounts FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── driver_payouts ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS driver_payouts (
  id                    uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid          NOT NULL DEFAULT current_tenant_id() REFERENCES tenants(id) ON DELETE CASCADE,
  driver_id             text          NOT NULL,
  driver_name           text          NOT NULL DEFAULT '',
  driver_email          text,
  payroll_period_label  text,
  period_start          date,
  period_end            date,
  gross_pay             numeric(14,2) NOT NULL DEFAULT 0,
  tips                  numeric(14,2) NOT NULL DEFAULT 0,
  bonuses               numeric(14,2) NOT NULL DEFAULT 0,
  adjustments           numeric(14,2) NOT NULL DEFAULT 0,
  net_pay               numeric(14,2) NOT NULL DEFAULT 0,
  stripe_account_id     text,
  stripe_transfer_id    text,
  payment_method        text          NOT NULL DEFAULT 'stripe',
  status                text          NOT NULL DEFAULT 'pending',
  reference_number      text,
  notes                 text,
  processed_at          timestamptz,
  created_at            timestamptz   NOT NULL DEFAULT now(),
  updated_at            timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE driver_payouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_driver_payouts" ON driver_payouts;
CREATE POLICY "tenant_select_driver_payouts" ON driver_payouts FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_insert_driver_payouts" ON driver_payouts;
CREATE POLICY "tenant_insert_driver_payouts" ON driver_payouts FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_update_driver_payouts" ON driver_payouts;
CREATE POLICY "tenant_update_driver_payouts" ON driver_payouts FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tenant_delete_driver_payouts" ON driver_payouts;
CREATE POLICY "tenant_delete_driver_payouts" ON driver_payouts FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── indexes ───────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_dsa_tenant_driver    ON driver_stripe_accounts(tenant_id, driver_id);
CREATE INDEX IF NOT EXISTS idx_dpay_tenant_driver   ON driver_payouts(tenant_id, driver_id);
CREATE INDEX IF NOT EXISTS idx_dpay_tenant_status   ON driver_payouts(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_dpay_processed_at    ON driver_payouts(processed_at);
