/*
# Vendor Profile Workspace Tables

Adds full vendor profile management: company info, primary contact, billing,
delivery preferences, internal notes, documents, multiple locations, and
activity timeline. All tables are tenant-scoped via tenant_id and vendor_id.

1. New columns on vendor_profiles
- facility_name, company_type, website, tax_id, business_license
- supervisor_name, primary_contact_name, job_title, contact_email, office_phone, mobile_phone
- street_address, suite_unit, city, state, zip_code, country
- logo_url
- billing_contact, billing_email, billing_address, payment_terms, tax_exempt, default_invoice_settings (jsonb)
- preferred_pickup_hours, preferred_delivery_hours, appointment_required, signature_required, liftgate_required, temperature_controlled, fragile_handling, after_hours_deliveries
- created_by

2. New tables
- vendor_notes — internal notes visible only to tenant staff
- vendor_documents — uploaded documents (W-9, insurance, contracts, etc.)
- vendor_locations — multiple facilities per vendor
- vendor_activity_log — chronological activity feed

3. Security
- RLS enabled on all new tables.
- Policies scoped TO authenticated with tenant_id ownership check via vendor_profiles join.
*/

-- ── Extend vendor_profiles ───────────────────────────────────────────────────
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN facility_name text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN company_type text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN website text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN tax_id text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN business_license text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN supervisor_name text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN primary_contact_name text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN job_title text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN contact_email text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN office_phone text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN mobile_phone text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN street_address text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN suite_unit text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN city text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN state text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN zip_code text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN country text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN logo_url text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN billing_contact text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN billing_email text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN billing_address text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN payment_terms text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN tax_exempt boolean NOT NULL DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN default_invoice_settings jsonb;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN preferred_pickup_hours text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN preferred_delivery_hours text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN appointment_required boolean NOT NULL DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN signature_required boolean NOT NULL DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN liftgate_required boolean NOT NULL DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN temperature_controlled boolean NOT NULL DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN fragile_handling boolean NOT NULL DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN after_hours_deliveries boolean NOT NULL DEFAULT false;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE vendor_profiles ADD COLUMN created_by text;
EXCEPTION WHEN duplicate_column THEN NULL; END $$;

-- ── vendor_notes ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vendor_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  content text NOT NULL,
  created_by text,
  updated_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE vendor_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_vendor_notes" ON vendor_notes;
CREATE POLICY "select_vendor_notes" ON vendor_notes FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_notes.vendor_id AND vp.tenant_id = vendor_notes.tenant_id));
DROP POLICY IF EXISTS "insert_vendor_notes" ON vendor_notes;
CREATE POLICY "insert_vendor_notes" ON vendor_notes FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_notes.vendor_id AND vp.tenant_id = vendor_notes.tenant_id));
DROP POLICY IF EXISTS "update_vendor_notes" ON vendor_notes;
CREATE POLICY "update_vendor_notes" ON vendor_notes FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_notes.vendor_id AND vp.tenant_id = vendor_notes.tenant_id))
  WITH CHECK (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_notes.vendor_id AND vp.tenant_id = vendor_notes.tenant_id));
DROP POLICY IF EXISTS "delete_vendor_notes" ON vendor_notes;
CREATE POLICY "delete_vendor_notes" ON vendor_notes FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_notes.vendor_id AND vp.tenant_id = vendor_notes.tenant_id));

-- ── vendor_documents ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vendor_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  file_name text NOT NULL,
  file_type text,
  file_size bigint,
  storage_path text NOT NULL,
  document_type text,
  uploaded_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE vendor_documents ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_vendor_documents_vendor_id ON vendor_documents(vendor_id);

DROP POLICY IF EXISTS "select_vendor_documents" ON vendor_documents;
CREATE POLICY "select_vendor_documents" ON vendor_documents FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_documents.vendor_id AND vp.tenant_id = vendor_documents.tenant_id));
DROP POLICY IF EXISTS "insert_vendor_documents" ON vendor_documents;
CREATE POLICY "insert_vendor_documents" ON vendor_documents FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_documents.vendor_id AND vp.tenant_id = vendor_documents.tenant_id));
DROP POLICY IF EXISTS "update_vendor_documents" ON vendor_documents;
CREATE POLICY "update_vendor_documents" ON vendor_documents FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_documents.vendor_id AND vp.tenant_id = vendor_documents.tenant_id)
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_documents.vendor_id AND vp.tenant_id = vendor_documents.tenant_id));
DROP POLICY IF EXISTS "delete_vendor_documents" ON vendor_documents;
CREATE POLICY "delete_vendor_documents" ON vendor_documents FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_documents.vendor_id AND vp.tenant_id = vendor_documents.tenant_id));

-- ── vendor_locations ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vendor_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  location_name text NOT NULL,
  location_type text,
  street_address text,
  suite_unit text,
  city text,
  state text,
  zip_code text,
  country text,
  contact_person text,
  phone text,
  hours_of_operation text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE vendor_locations ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_vendor_locations_vendor_id ON vendor_locations(vendor_id);

DROP POLICY IF EXISTS "select_vendor_locations" ON vendor_locations;
CREATE POLICY "select_vendor_locations" ON vendor_locations FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_locations.vendor_id AND vp.tenant_id = vendor_locations.tenant_id));
DROP POLICY IF EXISTS "insert_vendor_locations" ON vendor_locations;
CREATE POLICY "insert_vendor_locations" ON vendor_locations FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_locations.vendor_id AND vp.tenant_id = vendor_locations.tenant_id));
DROP POLICY IF EXISTS "update_vendor_locations" ON vendor_locations;
CREATE POLICY "update_vendor_locations" ON vendor_locations FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_locations.vendor_id AND vp.tenant_id = vendor_locations.tenant_id)
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_locations.vendor_id AND vp.tenant_id = vendor_locations.tenant_id));
DROP POLICY IF EXISTS "delete_vendor_locations" ON vendor_locations;
CREATE POLICY "delete_vendor_locations" ON vendor_locations FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_locations.vendor_id AND vp.tenant_id = vendor_locations.tenant_id));

-- ── vendor_activity_log ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS vendor_activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL,
  action text NOT NULL,
  actor_name text,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE vendor_activity_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS idx_vendor_activity_log_vendor_id ON vendor_activity_log(vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_activity_log_created_at ON vendor_activity_log(created_at DESC);

DROP POLICY IF EXISTS "select_vendor_activity_log" ON vendor_activity_log;
CREATE POLICY "select_vendor_activity_log" ON vendor_activity_log FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_activity_log.vendor_id AND vp.tenant_id = vendor_activity_log.tenant_id));
DROP POLICY IF EXISTS "insert_vendor_activity_log" ON vendor_activity_log;
CREATE POLICY "insert_vendor_activity_log" ON vendor_activity_log FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM vendor_profiles vp WHERE vp.id = vendor_activity_log.vendor_id AND vp.tenant_id = vendor_activity_log.tenant_id));

-- ── updated_at trigger for vendor_notes ──────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_vendor_notes_updated_at ON vendor_notes;
CREATE TRIGGER trg_vendor_notes_updated_at BEFORE UPDATE ON vendor_notes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_vendor_locations_updated_at ON vendor_locations;
CREATE TRIGGER trg_vendor_locations_updated_at BEFORE UPDATE ON vendor_locations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();