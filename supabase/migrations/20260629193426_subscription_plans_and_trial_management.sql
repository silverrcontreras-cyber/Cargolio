/*
# Subscription Plans & Trial Management

Creates the full subscription infrastructure:
  1. subscription_plans — platform-configurable tiers
  2. platform_settings  — trial duration, global toggles
  3. billing_events     — immutable payment/upgrade/downgrade log
  4. Extends tenants    — trial dates, plan FK, billing meta
  5. Trigger            — auto-sets trial dates on tenant INSERT
  6. Updated register_new_tenant — respects configured trial days
  7. Seeds 4 default plans + platform settings
*/

-- ── 1. Subscription Plans ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS subscription_plans (
  id              uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text    NOT NULL,
  description     text,
  price_monthly   numeric(10,2) NOT NULL DEFAULT 0,
  max_drivers     int     NOT NULL DEFAULT 10,
  max_admins      int     NOT NULL DEFAULT 1,
  is_active       boolean NOT NULL DEFAULT true,
  position        int     NOT NULL DEFAULT 0,
  stripe_price_id text,                          -- filled once Stripe is configured
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE subscription_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plans_public_read" ON subscription_plans FOR SELECT
  TO anon, authenticated USING (is_active = true);
CREATE POLICY "plans_super_admin_all" ON subscription_plans FOR ALL
  TO authenticated USING (current_user_role() = 'super_admin') WITH CHECK (current_user_role() = 'super_admin');

-- ── 2. Platform Settings (trial config + global toggles) ───────────────────────

CREATE TABLE IF NOT EXISTS platform_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "psettings_super_read" ON platform_settings FOR SELECT
  TO authenticated USING (current_user_role() = 'super_admin');
CREATE POLICY "psettings_super_write" ON platform_settings FOR ALL
  TO authenticated USING (current_user_role() = 'super_admin') WITH CHECK (current_user_role() = 'super_admin');

-- ── 3. Billing Events (immutable log) ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS billing_events (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_type  text NOT NULL CHECK (event_type IN (
    'trial_started','trial_extended','trial_expired',
    'subscription_activated','subscription_renewed','subscription_cancelled',
    'payment_succeeded','payment_failed','payment_past_due',
    'upgrade','downgrade','suspended','reactivated','refunded'
  )),
  plan_id     uuid REFERENCES subscription_plans(id) ON DELETE SET NULL,
  amount      numeric(10,2),
  description text,
  metadata    jsonb,
  performed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_events_tenant_idx ON billing_events(tenant_id);
CREATE INDEX IF NOT EXISTS billing_events_type_idx   ON billing_events(event_type);
CREATE INDEX IF NOT EXISTS billing_events_created_idx ON billing_events(created_at DESC);

ALTER TABLE billing_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "bevents_tenant_read" ON billing_events FOR SELECT
  TO authenticated USING (
    tenant_id = current_tenant_id() OR current_user_role() = 'super_admin'
  );
CREATE POLICY "bevents_super_insert" ON billing_events FOR INSERT
  TO authenticated WITH CHECK (current_user_role() = 'super_admin');

-- ── 4. Extend tenants ─────────────────────────────────────────────────────────

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS plan_id              uuid REFERENCES subscription_plans(id) ON DELETE SET NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS trial_starts_at      timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS trial_ends_at        timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS current_period_start timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS current_period_end   timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS billing_email        text;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS stripe_customer_id   text;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS stripe_subscription_id text;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS trial_reminder_sent  text; -- '7d','3d','1d','0d' bitmask as comma-separated

CREATE INDEX IF NOT EXISTS tenants_plan_idx           ON tenants(plan_id);
CREATE INDEX IF NOT EXISTS tenants_trial_ends_idx     ON tenants(trial_ends_at);
CREATE INDEX IF NOT EXISTS tenants_sub_status_idx     ON tenants(subscription_status);

-- ── 5. Trigger: auto-set trial dates on new tenant ────────────────────────────

CREATE OR REPLACE FUNCTION set_tenant_trial_dates()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  trial_days int;
  trial_enabled text;
BEGIN
  -- Read configured trial duration (default 30 days)
  SELECT value INTO trial_enabled FROM platform_settings WHERE key = 'trial_enabled';
  SELECT value INTO trial_days    FROM platform_settings WHERE key = 'trial_duration_days';

  IF trial_enabled IS DISTINCT FROM 'false' THEN
    trial_days := COALESCE(trial_days::int, 30);
    NEW.trial_starts_at := now();
    NEW.trial_ends_at   := now() + (trial_days || ' days')::interval;
    NEW.subscription_status := 'trial';
  ELSE
    -- Trials disabled; tenant starts expired until manually activated
    NEW.subscription_status := 'expired';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tenant_trial ON tenants;
CREATE TRIGGER trg_tenant_trial
  BEFORE INSERT ON tenants
  FOR EACH ROW
  WHEN (NEW.trial_starts_at IS NULL)
  EXECUTE FUNCTION set_tenant_trial_dates();

-- ── 6. Update register_new_tenant to return plan info ────────────────────────

CREATE OR REPLACE FUNCTION register_new_tenant(
  p_company_name  text,
  p_company_slug  text,
  p_admin_user_id uuid,
  p_first_name    text DEFAULT '',
  p_last_name     text DEFAULT ''
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_tenant_id uuid;
  v_slug      text := lower(trim(regexp_replace(p_company_slug, '[^a-z0-9]+', '-', 'g')));
BEGIN
  -- Slug must be unique
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = v_slug) THEN
    RETURN jsonb_build_object('error', 'This company URL is already taken. Please choose another.');
  END IF;

  -- Create tenant (trigger will set trial dates)
  INSERT INTO tenants (name, slug, subscription_status)
  VALUES (p_company_name, v_slug, 'trial')
  RETURNING id INTO v_tenant_id;

  -- Create admin profile
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name)
  ON CONFLICT (id) DO UPDATE
    SET tenant_id  = EXCLUDED.tenant_id,
        role       = EXCLUDED.role,
        first_name = EXCLUDED.first_name,
        last_name  = EXCLUDED.last_name;

  -- Log the trial_started billing event
  INSERT INTO billing_events (tenant_id, event_type, description)
  VALUES (v_tenant_id, 'trial_started', 'Free trial started on registration');

  RETURN jsonb_build_object('tenant_id', v_tenant_id);
END;
$$;

-- ── 7. Seed default plans ────────────────────────────────────────────────────

INSERT INTO subscription_plans (name, description, price_monthly, max_drivers, max_admins, position)
VALUES
  ('Starter',     'Perfect for small teams',              25.00,  10,   1, 1),
  ('Growth',      'Scale your operations',                50.00,  20,   2, 2),
  ('Professional','For growing logistics companies',      75.00,  30,   3, 3),
  ('Enterprise',  'Unlimited scale for large fleets',    100.00, 100,  10, 4)
ON CONFLICT DO NOTHING;

-- ── 8. Seed platform settings ─────────────────────────────────────────────────

INSERT INTO platform_settings (key, value) VALUES
  ('trial_enabled',       'true'),
  ('trial_duration_days', '30')
ON CONFLICT (key) DO NOTHING;

-- ── 9. Back-fill existing tenants that have no trial dates yet ───────────────

UPDATE tenants
SET
  trial_starts_at = COALESCE(trial_starts_at, created_at),
  trial_ends_at   = COALESCE(trial_ends_at,   created_at + interval '30 days'),
  subscription_status = COALESCE(
    NULLIF(subscription_status, ''),
    CASE
      WHEN (created_at + interval '30 days') > now() THEN 'trial'
      ELSE 'expired'
    END
  )
WHERE trial_starts_at IS NULL;
