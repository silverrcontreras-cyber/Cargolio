/*
# Auth, Driver Applications & Vendor Profiles

## Changes

1. New Tables
   - `driver_applications` — public driver applications submitted before admin approval
     - `id`, `first_name`, `last_name`, `email`, `phone`, `address`
     - `vehicle_type`, `vehicle_plate`
     - `has_insurance`, `has_license`, `notes`
     - `status` (pending | approved | rejected)
     - `submitted_at`, `reviewed_at`, `auth_user_id` (set on approval)
   - `vendor_profiles` — vendors created by admin, maps to Supabase Auth users
     - `id`, `name`, `email`, `phone`, `address`, `company`
     - `auth_user_id` (Supabase auth user id, set after user creation)
     - `status` (active | inactive | suspended)
   - `app_download_links` — single-row settings for mobile app store links
     - `ios_url`, `android_url`, `app_name`

2. Security
   - `driver_applications`: anon can INSERT (public form), authenticated can SELECT/UPDATE
   - `vendor_profiles`: authenticated only (admin manages)
   - `app_download_links`: authenticated read/write

3. Notes
   - All statements are idempotent (IF NOT EXISTS / DROP POLICY IF EXISTS)
   - No destructive operations
*/

-- ── driver_applications ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS driver_applications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name   text NOT NULL,
  last_name    text NOT NULL,
  email        text NOT NULL,
  phone        text NOT NULL,
  address      text,
  vehicle_type text NOT NULL,
  vehicle_plate text,
  has_insurance boolean NOT NULL DEFAULT false,
  has_license   boolean NOT NULL DEFAULT false,
  notes        text,
  status       text NOT NULL DEFAULT 'pending',
  submitted_at timestamptz DEFAULT now(),
  reviewed_at  timestamptz,
  auth_user_id uuid,
  created_at   timestamptz DEFAULT now()
);

ALTER TABLE driver_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_insert_applications" ON driver_applications;
CREATE POLICY "public_insert_applications" ON driver_applications FOR INSERT
TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "admin_select_applications" ON driver_applications;
CREATE POLICY "admin_select_applications" ON driver_applications FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "admin_update_applications" ON driver_applications;
CREATE POLICY "admin_update_applications" ON driver_applications FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

-- ── vendor_profiles ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS vendor_profiles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL,
  email        text UNIQUE NOT NULL,
  phone        text,
  address      text,
  company      text,
  auth_user_id uuid,
  status       text NOT NULL DEFAULT 'active',
  created_at   timestamptz DEFAULT now(),
  updated_at   timestamptz DEFAULT now()
);

ALTER TABLE vendor_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_select_vendors" ON vendor_profiles;
CREATE POLICY "admin_select_vendors" ON vendor_profiles FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_vendors" ON vendor_profiles;
CREATE POLICY "admin_insert_vendors" ON vendor_profiles FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "admin_update_vendors" ON vendor_profiles;
CREATE POLICY "admin_update_vendors" ON vendor_profiles FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "admin_delete_vendors" ON vendor_profiles;
CREATE POLICY "admin_delete_vendors" ON vendor_profiles FOR DELETE
TO authenticated USING (true);

-- ── app_download_links ────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS app_download_links (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_name     text NOT NULL DEFAULT 'CargoLio Driver',
  ios_url      text NOT NULL DEFAULT '',
  android_url  text NOT NULL DEFAULT '',
  updated_at   timestamptz DEFAULT now()
);

ALTER TABLE app_download_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_select_app_links" ON app_download_links;
CREATE POLICY "admin_select_app_links" ON app_download_links FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_app_links" ON app_download_links;
CREATE POLICY "admin_insert_app_links" ON app_download_links FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "admin_update_app_links" ON app_download_links;
CREATE POLICY "admin_update_app_links" ON app_download_links FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

-- Seed one default row so the admin can immediately configure it
INSERT INTO app_download_links (app_name, ios_url, android_url)
SELECT 'CargoLio Driver', '', ''
WHERE NOT EXISTS (SELECT 1 FROM app_download_links);
