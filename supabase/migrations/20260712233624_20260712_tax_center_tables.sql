/*
# Tax Center Tables

## Summary
Creates the tables needed for the Tax Center module: 1099 records per driver per year,
uploaded tax documents, an automation settings record per tenant, and a document event log.

## New Tables

### tax_1099_records
Stores one row per driver per tax year. Links to driver_profiles via driver_id.
Tracks total paid, status (pending / generated / sent / error), sent_at timestamp,
and an optional notes field. Generated and emailed via automation or manually.

Columns:
- id (uuid pk)
- tenant_id (uuid, FK tenants)
- driver_id (uuid, nullable — for cases where profile is deleted)
- driver_name (text)
- driver_email (text)
- tax_year (int, e.g. 2025)
- total_paid (numeric, total earnings for the year)
- status (text: pending | generated | sent | error)
- generated_at (timestamptz)
- sent_at (timestamptz)
- notes (text)
- created_at (timestamptz)
- updated_at (timestamptz)

### tax_documents
Stores metadata for uploaded/generated tax documents (1099s, expense reports, annual summaries).

Columns:
- id (uuid pk)
- tenant_id (uuid)
- name (text)
- doc_type (text: 1099 | tax_report | expense_report | annual_summary | uploaded)
- tax_year (int)
- file_url (text, optional)
- size_kb (int)
- created_at (timestamptz)

### tax_automation_settings
One row per tenant storing automation configuration.

Columns:
- id (uuid pk)
- tenant_id (uuid, unique)
- auto_generate_enabled (boolean)
- auto_email_enabled (boolean)
- generation_month (int, 1-12, default 1 for January)
- generation_day (int, 1-31, default 15)
- threshold_amount (numeric, default 600 — IRS 1099 threshold)
- delivery_date (date, optional explicit delivery date override)
- updated_at (timestamptz)

### tax_event_log
Audit trail for every 1099 generated or emailed. Immutable append-only log.

Columns:
- id (uuid pk)
- tenant_id (uuid)
- record_id (uuid, FK tax_1099_records)
- event_type (text: generated | emailed | resent | downloaded | viewed)
- driver_name (text)
- driver_email (text)
- tax_year (int)
- notes (text)
- created_at (timestamptz)

## Security
- RLS enabled on all tables.
- Policies scoped to authenticated users; tenant isolation via tenant_id = (select tenant_id from user_profiles where id = auth.uid()).
*/

-- ── tax_1099_records ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tax_1099_records (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid REFERENCES tenants(id) ON DELETE CASCADE,
  driver_id     uuid,
  driver_name   text NOT NULL DEFAULT '',
  driver_email  text NOT NULL DEFAULT '',
  tax_year      int  NOT NULL,
  total_paid    numeric NOT NULL DEFAULT 0,
  status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','generated','sent','error')),
  generated_at  timestamptz,
  sent_at       timestamptz,
  notes         text,
  created_at    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now()
);

ALTER TABLE tax_1099_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_1099" ON tax_1099_records;
CREATE POLICY "select_own_1099" ON tax_1099_records FOR SELECT
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "insert_own_1099" ON tax_1099_records;
CREATE POLICY "insert_own_1099" ON tax_1099_records FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "update_own_1099" ON tax_1099_records;
CREATE POLICY "update_own_1099" ON tax_1099_records FOR UPDATE
  TO authenticated
  USING  (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()))
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "delete_own_1099" ON tax_1099_records;
CREATE POLICY "delete_own_1099" ON tax_1099_records FOR DELETE
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

-- ── tax_documents ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tax_documents (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name       text NOT NULL,
  doc_type   text NOT NULL DEFAULT 'uploaded'
               CHECK (doc_type IN ('1099','tax_report','expense_report','annual_summary','uploaded')),
  tax_year   int  NOT NULL,
  file_url   text,
  size_kb    int  NOT NULL DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE tax_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_taxdocs" ON tax_documents;
CREATE POLICY "select_own_taxdocs" ON tax_documents FOR SELECT
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "insert_own_taxdocs" ON tax_documents;
CREATE POLICY "insert_own_taxdocs" ON tax_documents FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "update_own_taxdocs" ON tax_documents;
CREATE POLICY "update_own_taxdocs" ON tax_documents FOR UPDATE
  TO authenticated
  USING  (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()))
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "delete_own_taxdocs" ON tax_documents;
CREATE POLICY "delete_own_taxdocs" ON tax_documents FOR DELETE
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

-- ── tax_automation_settings ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tax_automation_settings (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id             uuid UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  auto_generate_enabled boolean NOT NULL DEFAULT false,
  auto_email_enabled    boolean NOT NULL DEFAULT false,
  generation_month      int     NOT NULL DEFAULT 1,
  generation_day        int     NOT NULL DEFAULT 15,
  threshold_amount      numeric NOT NULL DEFAULT 600,
  delivery_date         date,
  updated_at            timestamptz DEFAULT now()
);

ALTER TABLE tax_automation_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_tax_automation" ON tax_automation_settings;
CREATE POLICY "select_own_tax_automation" ON tax_automation_settings FOR SELECT
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "insert_own_tax_automation" ON tax_automation_settings;
CREATE POLICY "insert_own_tax_automation" ON tax_automation_settings FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "update_own_tax_automation" ON tax_automation_settings;
CREATE POLICY "update_own_tax_automation" ON tax_automation_settings FOR UPDATE
  TO authenticated
  USING  (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()))
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "delete_own_tax_automation" ON tax_automation_settings;
CREATE POLICY "delete_own_tax_automation" ON tax_automation_settings FOR DELETE
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

-- ── tax_event_log ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tax_event_log (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id    uuid REFERENCES tenants(id) ON DELETE CASCADE,
  record_id    uuid REFERENCES tax_1099_records(id) ON DELETE SET NULL,
  event_type   text NOT NULL
                 CHECK (event_type IN ('generated','emailed','resent','downloaded','viewed')),
  driver_name  text NOT NULL DEFAULT '',
  driver_email text NOT NULL DEFAULT '',
  tax_year     int,
  notes        text,
  created_at   timestamptz DEFAULT now()
);

ALTER TABLE tax_event_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_tax_log" ON tax_event_log;
CREATE POLICY "select_own_tax_log" ON tax_event_log FOR SELECT
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "insert_own_tax_log" ON tax_event_log;
CREATE POLICY "insert_own_tax_log" ON tax_event_log FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));
