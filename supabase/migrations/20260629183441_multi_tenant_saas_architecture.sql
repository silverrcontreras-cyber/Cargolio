/*
# Multi-Tenant SaaS Architecture — Cargolio Platform

## Overview
Transforms Cargolio into a multi-tenant SaaS platform where multiple companies
can subscribe and operate independently with complete data isolation.

## New Tables

### tenants
Each subscribing company is a tenant. Contains:
- Core identity: id, name, slug (unique URL key), logo_url, primary_color
- Contact: email, phone, address, city, state, country
- Subscription (Stripe-ready stubs): subscription_tier, subscription_status,
  stripe_customer_id, stripe_subscription_id
- Plan limits: max_drivers, max_warehouses, max_dispatchers
- is_own_tenant: true only for Cargolio's own delivery operations

### user_profiles
Links every auth.users record to a tenant and a role. Core of RBAC.
- id → auth.users(id)
- tenant_id → tenants(id) — NULL only for super_admin
- role: super_admin | admin | dispatcher | driver | client
- Profile: first_name, last_name, phone, avatar_url, is_active

## New SQL Functions (SECURITY DEFINER)
- current_tenant_id(): returns the calling user's tenant_id
- current_user_role(): returns the calling user's role
- register_new_tenant(): atomic tenant + admin profile creation for registration flow

## Modified Tables
tenant_id added to all existing tables for data isolation:
sticky_notes, calendar_events, chat_sessions, driver_profiles, driver_notes,
driver_documents, app_settings, integrations, routes, driver_applications,
vendor_profiles, app_download_links

## Security Model
- super_admin: full access to all tenants
- admin/dispatcher/driver/client: scoped to own tenant only
- driver_applications INSERT: open to anon (public application form)
- tenants SELECT: anon can read (needed for registration lookup)

## Seeds
- Cargolio inserted as first tenant (slug: cargolio, is_own_tenant: true)
- All existing rows backfilled with Cargolio tenant_id
- Cargolio tenant gets enterprise-level unlimited limits
*/

-- ── Tenants ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS tenants (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    text NOT NULL,
  slug                    text UNIQUE NOT NULL,
  logo_url                text,
  primary_color           text NOT NULL DEFAULT '#3b82f6',
  email                   text,
  phone                   text,
  address                 text,
  city                    text,
  state                   text,
  country                 text NOT NULL DEFAULT 'US',
  subscription_tier       text NOT NULL DEFAULT 'trial'
    CHECK (subscription_tier IN ('trial','starter','pro','enterprise')),
  subscription_status     text NOT NULL DEFAULT 'active'
    CHECK (subscription_status IN ('active','suspended','cancelled')),
  stripe_customer_id      text,
  stripe_subscription_id  text,
  max_drivers             int NOT NULL DEFAULT 10,
  max_warehouses          int NOT NULL DEFAULT 3,
  max_dispatchers         int NOT NULL DEFAULT 5,
  is_own_tenant           boolean NOT NULL DEFAULT false,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tenants_slug_idx ON tenants(slug);
CREATE INDEX IF NOT EXISTS tenants_status_idx ON tenants(subscription_status);
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;

-- ── User Profiles ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS user_profiles (
  id          uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id   uuid REFERENCES tenants(id) ON DELETE CASCADE,
  role        text NOT NULL DEFAULT 'driver'
    CHECK (role IN ('super_admin','admin','dispatcher','driver','client')),
  first_name  text NOT NULL DEFAULT '',
  last_name   text NOT NULL DEFAULT '',
  phone       text NOT NULL DEFAULT '',
  avatar_url  text,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_profiles_tenant_idx ON user_profiles(tenant_id);
CREATE INDEX IF NOT EXISTS user_profiles_role_idx ON user_profiles(role);
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

-- ── Seed Cargolio tenant ──────────────────────────────────────────────────────

INSERT INTO tenants (name, slug, is_own_tenant, subscription_tier, subscription_status,
                     max_drivers, max_warehouses, max_dispatchers)
VALUES ('Cargolio', 'cargolio', true, 'enterprise', 'active', 9999, 9999, 9999)
ON CONFLICT (slug) DO NOTHING;

-- ── Helper functions (SECURITY DEFINER — bypass RLS for internal use) ─────────

CREATE OR REPLACE FUNCTION current_tenant_id()
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION current_user_role()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM user_profiles WHERE id = auth.uid()
$$;

-- Atomic tenant + admin profile creation for the registration flow.
-- Runs as SECURITY DEFINER so the newly-authenticated user can create their tenant.
CREATE OR REPLACE FUNCTION register_new_tenant(
  p_company_name text,
  p_company_slug text,
  p_admin_user_id uuid,
  p_first_name text DEFAULT '',
  p_last_name text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant_id uuid;
  v_existing_profile uuid;
BEGIN
  -- Check slug availability
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = p_company_slug) THEN
    RETURN jsonb_build_object('error', 'Company URL already taken. Please choose another.');
  END IF;

  -- Check user doesn't already have a profile
  SELECT id INTO v_existing_profile FROM user_profiles WHERE id = p_admin_user_id;
  IF FOUND THEN
    RETURN jsonb_build_object('error', 'User already has a profile.');
  END IF;

  -- Create tenant
  INSERT INTO tenants (name, slug)
  VALUES (p_company_name, p_company_slug)
  RETURNING id INTO v_tenant_id;

  -- Create admin profile
  INSERT INTO user_profiles (id, tenant_id, role, first_name, last_name)
  VALUES (p_admin_user_id, v_tenant_id, 'admin', p_first_name, p_last_name);

  RETURN jsonb_build_object('tenant_id', v_tenant_id, 'role', 'admin');
END;
$$;

-- ── Migrate existing tables: add tenant_id ────────────────────────────────────

-- sticky_notes
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='sticky_notes' AND column_name='tenant_id') THEN
    ALTER TABLE sticky_notes ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE sticky_notes SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='sticky_notes' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE sticky_notes ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE sticky_notes ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS sticky_notes_tenant_idx ON sticky_notes(tenant_id);

-- calendar_events
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='calendar_events' AND column_name='tenant_id') THEN
    ALTER TABLE calendar_events ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE calendar_events SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='calendar_events' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE calendar_events ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE calendar_events ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS calendar_events_tenant_idx ON calendar_events(tenant_id);

-- chat_sessions
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='chat_sessions' AND column_name='tenant_id') THEN
    ALTER TABLE chat_sessions ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE chat_sessions SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='chat_sessions' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE chat_sessions ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE chat_sessions ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS chat_sessions_tenant_idx ON chat_sessions(tenant_id);

-- driver_profiles
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='driver_profiles' AND column_name='tenant_id') THEN
    ALTER TABLE driver_profiles ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE driver_profiles SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='driver_profiles' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE driver_profiles ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE driver_profiles ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS driver_profiles_tenant_idx ON driver_profiles(tenant_id);

-- driver_notes
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='driver_notes' AND column_name='tenant_id') THEN
    ALTER TABLE driver_notes ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE driver_notes SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='driver_notes' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE driver_notes ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE driver_notes ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;

-- driver_documents
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='driver_documents' AND column_name='tenant_id') THEN
    ALTER TABLE driver_documents ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE driver_documents SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='driver_documents' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE driver_documents ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE driver_documents ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;

-- app_settings — also fix unique constraint to be (tenant_id, key)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='app_settings' AND column_name='tenant_id') THEN
    ALTER TABLE app_settings ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE app_settings SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='app_settings' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE app_settings ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE app_settings ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;
ALTER TABLE app_settings DROP CONSTRAINT IF EXISTS app_settings_key_key;
CREATE UNIQUE INDEX IF NOT EXISTS app_settings_tenant_key_uniq ON app_settings(tenant_id, key);
CREATE INDEX IF NOT EXISTS app_settings_tenant_idx ON app_settings(tenant_id);

-- integrations — fix unique constraint to be (tenant_id, provider_slug)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='integrations' AND column_name='tenant_id') THEN
    ALTER TABLE integrations ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE integrations SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='integrations' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE integrations ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE integrations ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;
ALTER TABLE integrations DROP CONSTRAINT IF EXISTS integrations_provider_slug_key;
CREATE UNIQUE INDEX IF NOT EXISTS integrations_tenant_slug_uniq ON integrations(tenant_id, provider_slug);
CREATE INDEX IF NOT EXISTS integrations_tenant_idx ON integrations(tenant_id);

-- routes
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='routes' AND column_name='tenant_id') THEN
    ALTER TABLE routes ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE routes SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='routes' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE routes ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE routes ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS routes_tenant_idx ON routes(tenant_id);

-- driver_applications — keep tenant_id nullable (anon submits from public form)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='driver_applications' AND column_name='tenant_id') THEN
    ALTER TABLE driver_applications ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE driver_applications SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
CREATE INDEX IF NOT EXISTS driver_applications_tenant_idx ON driver_applications(tenant_id);

-- vendor_profiles — fix unique constraint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='tenant_id') THEN
    ALTER TABLE vendor_profiles ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE vendor_profiles SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE vendor_profiles ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE vendor_profiles ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;
ALTER TABLE vendor_profiles DROP CONSTRAINT IF EXISTS vendor_profiles_email_key;
CREATE UNIQUE INDEX IF NOT EXISTS vendor_profiles_tenant_email_uniq ON vendor_profiles(tenant_id, email);
CREATE INDEX IF NOT EXISTS vendor_profiles_tenant_idx ON vendor_profiles(tenant_id);

-- app_download_links
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='app_download_links' AND column_name='tenant_id') THEN
    ALTER TABLE app_download_links ADD COLUMN tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
  END IF;
END $$;
UPDATE app_download_links SET tenant_id = (SELECT id FROM tenants WHERE slug = 'cargolio') WHERE tenant_id IS NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='app_download_links' AND column_name='tenant_id' AND is_nullable='YES') THEN
    ALTER TABLE app_download_links ALTER COLUMN tenant_id SET NOT NULL;
    ALTER TABLE app_download_links ALTER COLUMN tenant_id SET DEFAULT current_tenant_id();
  END IF;
END $$;

-- ── RLS Policies ──────────────────────────────────────────────────────────────

-- TENANTS
DROP POLICY IF EXISTS "tenants_anon_read" ON tenants;
CREATE POLICY "tenants_anon_read" ON tenants FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS "tenants_select" ON tenants;
CREATE POLICY "tenants_select" ON tenants FOR SELECT TO authenticated
  USING (id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "tenants_insert" ON tenants;
CREATE POLICY "tenants_insert" ON tenants FOR INSERT TO authenticated
  WITH CHECK (current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "tenants_update" ON tenants;
CREATE POLICY "tenants_update" ON tenants FOR UPDATE TO authenticated
  USING (id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "tenants_delete" ON tenants;
CREATE POLICY "tenants_delete" ON tenants FOR DELETE TO authenticated
  USING (current_user_role() = 'super_admin');

-- USER_PROFILES
DROP POLICY IF EXISTS "profiles_select" ON user_profiles;
CREATE POLICY "profiles_select" ON user_profiles FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR tenant_id = current_tenant_id()
    OR current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS "profiles_insert" ON user_profiles;
CREATE POLICY "profiles_insert" ON user_profiles FOR INSERT TO authenticated
  WITH CHECK (
    id = auth.uid()
    OR current_user_role() IN ('super_admin','admin')
  );

DROP POLICY IF EXISTS "profiles_update" ON user_profiles;
CREATE POLICY "profiles_update" ON user_profiles FOR UPDATE TO authenticated
  USING (
    id = auth.uid()
    OR (tenant_id = current_tenant_id() AND current_user_role() = 'admin')
    OR current_user_role() = 'super_admin'
  )
  WITH CHECK (
    id = auth.uid()
    OR (tenant_id = current_tenant_id() AND current_user_role() = 'admin')
    OR current_user_role() = 'super_admin'
  );

DROP POLICY IF EXISTS "profiles_delete" ON user_profiles;
CREATE POLICY "profiles_delete" ON user_profiles FOR DELETE TO authenticated
  USING (
    (tenant_id = current_tenant_id() AND current_user_role() = 'admin')
    OR current_user_role() = 'super_admin'
  );

-- STICKY_NOTES
DROP POLICY IF EXISTS "sticky_select" ON sticky_notes; DROP POLICY IF EXISTS "sticky_insert" ON sticky_notes;
DROP POLICY IF EXISTS "sticky_update" ON sticky_notes; DROP POLICY IF EXISTS "sticky_delete" ON sticky_notes;
CREATE POLICY "sticky_select" ON sticky_notes FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "sticky_insert" ON sticky_notes FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "sticky_update" ON sticky_notes FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "sticky_delete" ON sticky_notes FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- CALENDAR_EVENTS
DROP POLICY IF EXISTS "cal_select" ON calendar_events; DROP POLICY IF EXISTS "cal_insert" ON calendar_events;
DROP POLICY IF EXISTS "cal_update" ON calendar_events; DROP POLICY IF EXISTS "cal_delete" ON calendar_events;
CREATE POLICY "cal_select" ON calendar_events FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "cal_insert" ON calendar_events FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "cal_update" ON calendar_events FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "cal_delete" ON calendar_events FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- CHAT_SESSIONS
DROP POLICY IF EXISTS "chat_sess_select" ON chat_sessions; DROP POLICY IF EXISTS "chat_sess_insert" ON chat_sessions;
DROP POLICY IF EXISTS "chat_sess_update" ON chat_sessions; DROP POLICY IF EXISTS "chat_sess_delete" ON chat_sessions;
CREATE POLICY "chat_sess_select" ON chat_sessions FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "chat_sess_insert" ON chat_sessions FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "chat_sess_update" ON chat_sessions FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "chat_sess_delete" ON chat_sessions FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- CHAT_MESSAGES (scoped through parent chat_sessions)
DROP POLICY IF EXISTS "chat_msg_select" ON chat_messages; DROP POLICY IF EXISTS "chat_msg_insert" ON chat_messages;
DROP POLICY IF EXISTS "chat_msg_delete" ON chat_messages;
CREATE POLICY "chat_msg_select" ON chat_messages FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM chat_sessions s WHERE s.id = chat_messages.session_id
    AND (s.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')));
CREATE POLICY "chat_msg_insert" ON chat_messages FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM chat_sessions s WHERE s.id = chat_messages.session_id
    AND (s.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')));
CREATE POLICY "chat_msg_delete" ON chat_messages FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM chat_sessions s WHERE s.id = chat_messages.session_id
    AND (s.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')));

-- DRIVER_PROFILES
DROP POLICY IF EXISTS "dp_select" ON driver_profiles; DROP POLICY IF EXISTS "dp_insert" ON driver_profiles;
DROP POLICY IF EXISTS "dp_update" ON driver_profiles; DROP POLICY IF EXISTS "dp_delete" ON driver_profiles;
CREATE POLICY "dp_select" ON driver_profiles FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dp_insert" ON driver_profiles FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dp_update" ON driver_profiles FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dp_delete" ON driver_profiles FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- DRIVER_NOTES
DROP POLICY IF EXISTS "dn_select" ON driver_notes; DROP POLICY IF EXISTS "dn_insert" ON driver_notes;
DROP POLICY IF EXISTS "dn_update" ON driver_notes; DROP POLICY IF EXISTS "dn_delete" ON driver_notes;
CREATE POLICY "dn_select" ON driver_notes FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dn_insert" ON driver_notes FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dn_update" ON driver_notes FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dn_delete" ON driver_notes FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- DRIVER_DOCUMENTS
DROP POLICY IF EXISTS "dd_select" ON driver_documents; DROP POLICY IF EXISTS "dd_insert" ON driver_documents;
DROP POLICY IF EXISTS "dd_update" ON driver_documents; DROP POLICY IF EXISTS "dd_delete" ON driver_documents;
CREATE POLICY "dd_select" ON driver_documents FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dd_insert" ON driver_documents FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dd_update" ON driver_documents FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "dd_delete" ON driver_documents FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- APP_SETTINGS
DROP POLICY IF EXISTS "as_select" ON app_settings; DROP POLICY IF EXISTS "as_insert" ON app_settings;
DROP POLICY IF EXISTS "as_update" ON app_settings; DROP POLICY IF EXISTS "as_delete" ON app_settings;
CREATE POLICY "as_select" ON app_settings FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "as_insert" ON app_settings FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "as_update" ON app_settings FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "as_delete" ON app_settings FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- INTEGRATIONS
DROP POLICY IF EXISTS "int_select" ON integrations; DROP POLICY IF EXISTS "int_insert" ON integrations;
DROP POLICY IF EXISTS "int_update" ON integrations; DROP POLICY IF EXISTS "int_delete" ON integrations;
CREATE POLICY "int_select" ON integrations FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "int_insert" ON integrations FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "int_update" ON integrations FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "int_delete" ON integrations FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- ROUTES
DROP POLICY IF EXISTS "rt_select" ON routes; DROP POLICY IF EXISTS "rt_insert" ON routes;
DROP POLICY IF EXISTS "rt_update" ON routes; DROP POLICY IF EXISTS "rt_delete" ON routes;
CREATE POLICY "rt_select" ON routes FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "rt_insert" ON routes FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "rt_update" ON routes FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "rt_delete" ON routes FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- ROUTE_STOPS (scoped through parent routes)
DROP POLICY IF EXISTS "rts_select" ON route_stops; DROP POLICY IF EXISTS "rts_insert" ON route_stops;
DROP POLICY IF EXISTS "rts_update" ON route_stops; DROP POLICY IF EXISTS "rts_delete" ON route_stops;
CREATE POLICY "rts_select" ON route_stops FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM routes r WHERE r.id = route_stops.route_id
    AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')));
CREATE POLICY "rts_insert" ON route_stops FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM routes r WHERE r.id = route_stops.route_id
    AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')));
CREATE POLICY "rts_update" ON route_stops FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM routes r WHERE r.id = route_stops.route_id
    AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')))
  WITH CHECK (EXISTS (SELECT 1 FROM routes r WHERE r.id = route_stops.route_id
    AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')));
CREATE POLICY "rts_delete" ON route_stops FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM routes r WHERE r.id = route_stops.route_id
    AND (r.tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')));

-- DRIVER_APPLICATIONS (anon INSERT for public form)
DROP POLICY IF EXISTS "da_anon_insert" ON driver_applications; DROP POLICY IF EXISTS "da_select" ON driver_applications;
DROP POLICY IF EXISTS "da_update" ON driver_applications; DROP POLICY IF EXISTS "da_delete" ON driver_applications;
CREATE POLICY "da_anon_insert" ON driver_applications FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "da_select" ON driver_applications FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin'
    OR (tenant_id IS NULL AND current_user_role() IN ('admin','super_admin')));
CREATE POLICY "da_update" ON driver_applications FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "da_delete" ON driver_applications FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- VENDOR_PROFILES
DROP POLICY IF EXISTS "vp_select" ON vendor_profiles; DROP POLICY IF EXISTS "vp_insert" ON vendor_profiles;
DROP POLICY IF EXISTS "vp_update" ON vendor_profiles; DROP POLICY IF EXISTS "vp_delete" ON vendor_profiles;
CREATE POLICY "vp_select" ON vendor_profiles FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "vp_insert" ON vendor_profiles FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "vp_update" ON vendor_profiles FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "vp_delete" ON vendor_profiles FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

-- APP_DOWNLOAD_LINKS
DROP POLICY IF EXISTS "adl_select" ON app_download_links; DROP POLICY IF EXISTS "adl_insert" ON app_download_links;
DROP POLICY IF EXISTS "adl_update" ON app_download_links; DROP POLICY IF EXISTS "adl_delete" ON app_download_links;
CREATE POLICY "adl_select" ON app_download_links FOR SELECT TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "adl_insert" ON app_download_links FOR INSERT TO authenticated
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "adl_update" ON app_download_links FOR UPDATE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin')
  WITH CHECK (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
CREATE POLICY "adl_delete" ON app_download_links FOR DELETE TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');
