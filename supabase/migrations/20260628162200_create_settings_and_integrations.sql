/*
# Create app_settings and integrations tables

## Purpose
Persistence layer for the CargoLio Settings page, including the Auto Assign toggle
and all third-party delivery provider integrations.

## 1. New Tables

### app_settings
Key-value store for all application-level configuration.
- `id` — auto-increment primary key
- `key` — unique setting name (e.g. 'auto_assign', 'business_name')
- `value` — setting value as text (JSON-encoded for complex values)
- `updated_at` — last modification timestamp

### integrations
One row per supported third-party delivery provider.
- `id` — UUID primary key
- `provider_slug` — unique machine identifier (e.g. 'uber_direct')
- `provider_name` — display name shown in the UI
- `enabled` — whether this integration is active
- `api_key` — provider API key
- `secret_key` — provider secret / token (stored encrypted at rest by Supabase)
- `webhook_url` — inbound webhook endpoint for this provider
- `status` — connection health ('disconnected' | 'connected' | 'error' | 'testing')
- `last_sync` — timestamp of last successful API sync
- `created_at`, `updated_at` — row timestamps

## 2. Security
- RLS enabled on both tables.
- Policies use `TO anon, authenticated` because this is a single-tenant admin
  application with no user sign-in; all requests use the anon key.
- `USING (true)` is intentional here — data is shared/public within the tenant.

## 3. Seed Data
- `app_settings`: all default values inserted; skipped on conflict so existing
  user data is never overwritten.
- `integrations`: one row per supported provider (all disconnected by default);
  skipped on conflict.
*/

-- ── app_settings ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS app_settings (
  id    bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  key   text   UNIQUE NOT NULL,
  value text   NOT NULL DEFAULT '',
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_app_settings" ON app_settings;
CREATE POLICY "anon_select_app_settings" ON app_settings
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_app_settings" ON app_settings;
CREATE POLICY "anon_insert_app_settings" ON app_settings
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_app_settings" ON app_settings;
CREATE POLICY "anon_update_app_settings" ON app_settings
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_app_settings" ON app_settings;
CREATE POLICY "anon_delete_app_settings" ON app_settings
  FOR DELETE TO anon, authenticated USING (true);

INSERT INTO app_settings (key, value) VALUES
  ('auto_assign',            'false'),
  ('business_name',          'CargoLio Inc.'),
  ('admin_email',            'admin@cargolio.com'),
  ('support_phone',          '+1 555-CARGO'),
  ('address',                '123 Delivery Lane, San Francisco, CA 94102'),
  ('time_zone',              'America/Los_Angeles'),
  ('dispatch_radius',        '15'),
  ('driver_assignment_rule', 'closest'),
  ('max_delivery_distance',  '25'),
  ('driver_capacity_limit',  '5'),
  ('driver_priority_rule',   'rating'),
  ('vehicle_restrictions',   'none'),
  ('delivery_time_buffer',   '5'),
  ('auto_assign_timeout',    '180'),
  ('preferred_provider',     'internal'),
  ('auto_provider_selection','false'),
  ('lowest_cost_routing',    'false'),
  ('fastest_driver_routing', 'true'),
  ('internal_drivers_first', 'true'),
  ('overflow_dispatch',      'false'),
  ('overflow_timeout',       '3'),
  ('overflow_provider',      'uber_direct'),
  ('2fa_enabled',            'false'),
  ('session_timeout',        '30'),
  ('ip_whitelist',           'false'),
  ('sms_alerts',             'true'),
  ('email_notifications',    'true'),
  ('push_notifications',     'true'),
  ('slack_integration',      'false'),
  ('slack_webhook',          ''),
  ('teams_integration',      'false'),
  ('teams_webhook',          '')
ON CONFLICT (key) DO NOTHING;

-- ── integrations ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS integrations (
  id            uuid  PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_slug text  UNIQUE NOT NULL,
  provider_name text  NOT NULL,
  enabled       boolean NOT NULL DEFAULT false,
  api_key       text  NOT NULL DEFAULT '',
  secret_key    text  NOT NULL DEFAULT '',
  webhook_url   text  NOT NULL DEFAULT '',
  status        text  NOT NULL DEFAULT 'disconnected'
                  CHECK (status IN ('disconnected','connected','error','testing')),
  last_sync     timestamptz,
  created_at    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now()
);

ALTER TABLE integrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_integrations" ON integrations;
CREATE POLICY "anon_select_integrations" ON integrations
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_integrations" ON integrations;
CREATE POLICY "anon_insert_integrations" ON integrations
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "anon_update_integrations" ON integrations;
CREATE POLICY "anon_update_integrations" ON integrations
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "anon_delete_integrations" ON integrations;
CREATE POLICY "anon_delete_integrations" ON integrations
  FOR DELETE TO anon, authenticated USING (true);

INSERT INTO integrations (provider_slug, provider_name) VALUES
  ('uber_direct',   'Uber Direct'),
  ('uber_eats',     'Uber Eats'),
  ('doordash_drive','DoorDash Drive'),
  ('grubhub',       'Grubhub'),
  ('postmates',     'Postmates'),
  ('ontime360',     'OnTime 360'),
  ('roadie',        'Roadie'),
  ('shipday',       'Shipday'),
  ('circuit',       'Circuit for Teams')
ON CONFLICT (provider_slug) DO NOTHING;
