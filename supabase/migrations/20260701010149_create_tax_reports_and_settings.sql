/*
# Tax Reports & Auto-Generation Settings

## Summary
Creates two tables to support the Tax Center feature in the Financial Reports module.
All data is read-only aggregates computed from existing financial records — no new
financial transactions, payments, reimbursements, drivers, or vendors are created.

## New Tables

### tax_reports
Stores one generated tax report record per (tenant, tax_year, report_type).
A UNIQUE constraint prevents duplicates. Generating the same report twice will
UPDATE the existing record rather than insert a new one.

Columns:
- id           – UUID primary key
- tenant_id    – UUID foreign key to tenants table (for isolation)
- tax_year     – Integer (e.g. 2025) — the fiscal/calendar year covered
- report_type  – Text enum: year_end | driver_tax | vendor_tax | annual_pl |
                 annual_expenses | annual_revenue
- status       – Text enum: not_generated | generated | sent | downloaded
- data_snapshot– JSONB snapshot of computed financial figures at generation time
                 (references existing data, never creates new records)
- generated_at – Timestamp when the report was generated / last updated
- sent_at      – Timestamp when the report was emailed
- downloaded_at– Timestamp when the report was downloaded
- created_at   – Record creation timestamp
- updated_at   – Auto-updated timestamp

UNIQUE(tenant_id, tax_year, report_type) — enforces no-duplicate guarantee.

### tax_settings
Stores auto-generation preferences per tenant (one row per tenant).

Columns:
- id              – UUID primary key
- tenant_id       – UUID foreign key to tenants; UNIQUE per tenant
- auto_generate   – Boolean flag (default false)
- generation_month– Integer 1-12, month to auto-generate (e.g. 1 = January)
- generation_day  – Integer 1-31, day of month to auto-generate
- tax_year        – Integer, default tax year for auto-generation
- created_at      – Record creation timestamp
- updated_at      – Auto-updated timestamp

## Security
- RLS enabled on both tables.
- Policies use current_tenant_id() helper (same pattern as all other tables).
- super_admin role can read all records across tenants.
- Separate SELECT / INSERT / UPDATE / DELETE policies (no FOR ALL).
*/

-- ── tax_reports ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS tax_reports (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  tax_year      INTEGER     NOT NULL,
  report_type   TEXT        NOT NULL,
  status        TEXT        NOT NULL DEFAULT 'not_generated'
                            CHECK (status IN ('not_generated','generated','sent','downloaded')),
  data_snapshot JSONB,
  generated_at  TIMESTAMPTZ,
  sent_at       TIMESTAMPTZ,
  downloaded_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tax_reports_no_duplicate UNIQUE (tenant_id, tax_year, report_type)
);

ALTER TABLE tax_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_tax_reports" ON tax_reports;
CREATE POLICY "select_tax_reports" ON tax_reports FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_tax_reports" ON tax_reports;
CREATE POLICY "insert_tax_reports" ON tax_reports FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_tax_reports" ON tax_reports;
CREATE POLICY "update_tax_reports" ON tax_reports FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_tax_reports" ON tax_reports;
CREATE POLICY "delete_tax_reports" ON tax_reports FOR DELETE
  TO authenticated
  USING (tenant_id = current_tenant_id());

-- ── tax_settings ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS tax_settings (
  id               UUID     PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        UUID     NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  auto_generate    BOOLEAN  NOT NULL DEFAULT FALSE,
  generation_month INTEGER  DEFAULT 1 CHECK (generation_month BETWEEN 1 AND 12),
  generation_day   INTEGER  DEFAULT 31 CHECK (generation_day BETWEEN 1 AND 31),
  tax_year         INTEGER  DEFAULT EXTRACT(YEAR FROM NOW())::INTEGER,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tax_settings_one_per_tenant UNIQUE (tenant_id)
);

ALTER TABLE tax_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_tax_settings" ON tax_settings;
CREATE POLICY "select_tax_settings" ON tax_settings FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_tax_settings" ON tax_settings;
CREATE POLICY "insert_tax_settings" ON tax_settings FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_tax_settings" ON tax_settings;
CREATE POLICY "update_tax_settings" ON tax_settings FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_tax_settings" ON tax_settings;
CREATE POLICY "delete_tax_settings" ON tax_settings FOR DELETE
  TO authenticated
  USING (tenant_id = current_tenant_id());
