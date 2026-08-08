/*
# Enterprise Subscription & Free Trial System (Phase 6)

## Overview
Enhances the existing subscription system to support the full Phase 6 requirements:
- Adds `billing_status` to tenants for tracking billing state separately from subscription state
- Adds overage pricing fields to subscription_plans for plans that charge per extra driver
- Adds `overage_description` for human-readable overage info shown in the UI

## Modified Tables
1. `tenants`
   - `billing_status` (text, default 'none') — one of: 'none', 'trial', 'active', 'past_due', 'canceled', 'no_payment_method'
     Tracks the billing lifecycle independently from subscription_status.

2. `subscription_plans`
   - `overage_price_per_driver` (numeric, nullable) — price per extra driver beyond the included limit
   - `overage_description` (text, nullable) — human-readable overage explanation for display
   - `overage_enabled` (boolean, default false) — whether this plan charges for overage

## Important Notes
1. This migration is additive only — no data is lost.
2. Existing plans keep their current values; overage fields default to disabled/null.
3. The `billing_status` column defaults to 'none' and will be set to 'trial' when
   a trial starts, 'active' when a subscription is activated, etc.
*/

-- ── 1. Add billing_status to tenants ──────────────────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'tenants' AND column_name = 'billing_status'
  ) THEN
    ALTER TABLE tenants ADD COLUMN billing_status text NOT NULL DEFAULT 'none';
  END IF;
END $$;

-- ── 2. Add overage fields to subscription_plans ───────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'overage_enabled'
  ) THEN
    ALTER TABLE subscription_plans ADD COLUMN overage_enabled boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'overage_price_per_driver'
  ) THEN
    ALTER TABLE subscription_plans ADD COLUMN overage_price_per_driver numeric;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'overage_description'
  ) THEN
    ALTER TABLE subscription_plans ADD COLUMN overage_description text;
  END IF;
END $$;

-- ── 3. Set billing_status for existing tenants based on subscription_status ───

UPDATE tenants SET billing_status = 'trial' WHERE subscription_status = 'trial' AND billing_status = 'none';
UPDATE tenants SET billing_status = 'active' WHERE subscription_status = 'active' AND billing_status = 'none';
UPDATE tenants SET billing_status = 'past_due' WHERE subscription_status = 'past_due' AND billing_status = 'none';
UPDATE tenants SET billing_status = 'canceled' WHERE subscription_status = 'cancelled' AND billing_status = 'none';
