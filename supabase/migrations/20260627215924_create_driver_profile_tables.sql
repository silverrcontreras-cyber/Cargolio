/*
# Driver Profiles, Notes, and Documents

Single-tenant schema (no sign-in required) for extended driver profile data.

1. New Tables
   - `driver_profiles`: Extended per-driver data keyed by string driver ID.
     Stores photo URL, contact info, active status, vehicle details (make/model/year/
     color/plate/photo), vehicle types (sedan/suv/truck/hatchback/van/tall/transit),
     cargo capacities, seats-fold-down flag, work permit filename/url.
   - `driver_notes`: Admin notes on a driver, with author and timestamp.
   - `driver_documents`: Uploaded contract/document records per driver.

2. Security
   - RLS enabled on all three tables.
   - Policies grant full CRUD to both `anon` and `authenticated` roles because this
     is a single-tenant admin dashboard with no user sign-in.
*/

-- ── driver_profiles ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS driver_profiles (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id           text NOT NULL UNIQUE,
  full_name           text NOT NULL DEFAULT '',
  email               text NOT NULL DEFAULT '',
  phone               text NOT NULL DEFAULT '',
  address             text NOT NULL DEFAULT '',
  photo_url           text,
  active              boolean NOT NULL DEFAULT true,
  vehicle_make        text NOT NULL DEFAULT '',
  vehicle_model       text NOT NULL DEFAULT '',
  vehicle_year        text NOT NULL DEFAULT '',
  vehicle_plate       text NOT NULL DEFAULT '',
  vehicle_color       text NOT NULL DEFAULT '',
  vehicle_photo_url   text,
  vehicle_types       text[] NOT NULL DEFAULT '{}',
  boxes_capacity      int NOT NULL DEFAULT 0,
  luggage_capacity    int NOT NULL DEFAULT 0,
  seats_fold_down     boolean NOT NULL DEFAULT false,
  work_permit_name    text,
  work_permit_url     text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE driver_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dp_select" ON driver_profiles;
CREATE POLICY "dp_select" ON driver_profiles FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "dp_insert" ON driver_profiles;
CREATE POLICY "dp_insert" ON driver_profiles FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "dp_update" ON driver_profiles;
CREATE POLICY "dp_update" ON driver_profiles FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "dp_delete" ON driver_profiles;
CREATE POLICY "dp_delete" ON driver_profiles FOR DELETE TO anon, authenticated USING (true);

-- ── driver_notes ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS driver_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id   text NOT NULL,
  note        text NOT NULL,
  created_by  text NOT NULL DEFAULT 'Admin',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS driver_notes_driver_id_idx ON driver_notes (driver_id);

ALTER TABLE driver_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dn_select" ON driver_notes;
CREATE POLICY "dn_select" ON driver_notes FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "dn_insert" ON driver_notes;
CREATE POLICY "dn_insert" ON driver_notes FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "dn_update" ON driver_notes;
CREATE POLICY "dn_update" ON driver_notes FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "dn_delete" ON driver_notes;
CREATE POLICY "dn_delete" ON driver_notes FOR DELETE TO anon, authenticated USING (true);

-- ── driver_documents ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS driver_documents (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id   text NOT NULL,
  name        text NOT NULL,
  type        text NOT NULL DEFAULT 'contract',
  file_data   text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS driver_documents_driver_id_idx ON driver_documents (driver_id);

ALTER TABLE driver_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dd_select" ON driver_documents;
CREATE POLICY "dd_select" ON driver_documents FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "dd_insert" ON driver_documents;
CREATE POLICY "dd_insert" ON driver_documents FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "dd_update" ON driver_documents;
CREATE POLICY "dd_update" ON driver_documents FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "dd_delete" ON driver_documents;
CREATE POLICY "dd_delete" ON driver_documents FOR DELETE TO anon, authenticated USING (true);
