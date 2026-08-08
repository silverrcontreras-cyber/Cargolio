/*
# Subscription Selection & Trial Activation

## Purpose
Adds per-plan trial configuration columns and new platform-wide settings
for the post-email-verification onboarding flow.

## Changes to subscription_plans
New columns (all nullable, all optional — existing plans are unaffected):
- price_annual            numeric(10,2) — annual price (if available)
- max_dispatchers         integer       — included dispatchers (nullable = unlimited)
- max_users               integer       — included users (nullable = unlimited)
- features                jsonb         — array of feature strings to display
- trial_length_days       integer       — per-plan trial override (falls back to platform default)
- is_recommended          boolean       — shows "Recommended" badge
- trial_enabled           boolean       — per-plan trial toggle
- credit_card_required    boolean       — per-plan CC requirement
- auto_convert_to_paid    boolean       — auto-convert trial to paid on expiry
- grace_period_days       integer       — grace period after failed payment
- trial_reminder_schedule integer[]    — days remaining to send reminders

## New platform_settings keys
- trial_credit_card_required  ('true') — global default for CC requirement
- trial_auto_convert_to_paid  ('true') — global default for auto-conversion
- trial_grace_period_days     ('7')    — global default grace period
- trial_reminder_schedule     ('14,7,3,1,0') — global default reminder days

## Security
- No RLS changes (existing public read on subscription_plans covers new columns)
- Existing plans are NOT affected — all new columns are nullable/optional
*/

-- ── 1. Add per-plan columns to subscription_plans ───────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'price_annual') THEN
    ALTER TABLE subscription_plans ADD COLUMN price_annual numeric(10,2);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'max_dispatchers') THEN
    ALTER TABLE subscription_plans ADD COLUMN max_dispatchers integer;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'max_users') THEN
    ALTER TABLE subscription_plans ADD COLUMN max_users integer;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'features') THEN
    ALTER TABLE subscription_plans ADD COLUMN features jsonb DEFAULT '[]'::jsonb;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'trial_length_days') THEN
    ALTER TABLE subscription_plans ADD COLUMN trial_length_days integer;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'is_recommended') THEN
    ALTER TABLE subscription_plans ADD COLUMN is_recommended boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'trial_enabled') THEN
    ALTER TABLE subscription_plans ADD COLUMN trial_enabled boolean;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'credit_card_required') THEN
    ALTER TABLE subscription_plans ADD COLUMN credit_card_required boolean;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'auto_convert_to_paid') THEN
    ALTER TABLE subscription_plans ADD COLUMN auto_convert_to_paid boolean;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'grace_period_days') THEN
    ALTER TABLE subscription_plans ADD COLUMN grace_period_days integer;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'subscription_plans' AND column_name = 'trial_reminder_schedule') THEN
    ALTER TABLE subscription_plans ADD COLUMN trial_reminder_schedule integer[] DEFAULT ARRAY[14, 7, 3, 1, 0];
  END IF;
END $$;

-- ── 2. Add new platform_settings keys ────────────────────────────────────────

INSERT INTO platform_settings (key, value) VALUES
  ('trial_credit_card_required',  'true'),
  ('trial_auto_convert_to_paid',  'true'),
  ('trial_grace_period_days',     '7'),
  ('trial_reminder_schedule',     '14,7,3,1,0')
ON CONFLICT (key) DO NOTHING;

-- ── 3. Add columns to tenants for the new onboarding flow ─────────────────────

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'tenants' AND column_name = 'trial_plan_id') THEN
    ALTER TABLE tenants ADD COLUMN trial_plan_id uuid REFERENCES subscription_plans(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'tenants' AND column_name = 'trial_payment_method_id') THEN
    ALTER TABLE tenants ADD COLUMN trial_payment_method_id text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'tenants' AND column_name = 'trial_auto_convert') THEN
    ALTER TABLE tenants ADD COLUMN trial_auto_convert boolean NOT NULL DEFAULT true;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name = 'tenants' AND column_name = 'grace_period_ends_at') THEN
    ALTER TABLE tenants ADD COLUMN grace_period_ends_at timestamptz;
  END IF;
END $$;

-- ── 4. Backfill is_recommended for the Growth plan ────────────────────────────

UPDATE subscription_plans SET is_recommended = true WHERE name = 'Growth';

-- ── 5. Backfill features for existing plans ──────────────────────────────────

UPDATE subscription_plans SET features = '[
  "All Cargolio features",
  "Live dispatch & tracking",
  "Driver management",
  "Customer portal",
  "Email support"
]'::jsonb WHERE name = 'Starter' AND features = '[]'::jsonb;

UPDATE subscription_plans SET features = '[
  "Everything in Starter",
  "Up to 100 drivers",
  "Route optimization",
  "AI dispatch assistant",
  "Priority support"
]'::jsonb WHERE name = 'Growth' AND features = '[]'::jsonb;

UPDATE subscription_plans SET features = '[
  "Everything in Growth",
  "Up to 200 drivers",
  "Advanced analytics",
  "Custom integrations",
  "Dedicated account manager"
]'::jsonb WHERE name = 'Professional' AND features = '[]'::jsonb;

UPDATE subscription_plans SET features = '[
  "Everything in Professional",
  "Unlimited drivers & admins",
  "White-label branding",
  "API access",
  "24/7 phone support",
  "Custom SLA"
]'::jsonb WHERE name = 'Enterprise' AND features = '[]'::jsonb;
