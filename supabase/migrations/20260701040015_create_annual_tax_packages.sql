/*
# Annual Tax Package System

Creates three tables that power the end-to-end Annual Tax Package workflow in Cargolio —
from generating tax documents to delivering them to contractors/vendors and tracking every
action for compliance and audit purposes.

## New Tables

### annual_tax_packages
One record per "send batch" that a company creates. Tracks the overall status of a
complete year-end tax mailing — who created it, for which tax year, how many recipients
were included, and how many were successfully sent.

Columns:
- id (uuid, primary key)
- tenant_id (uuid, RLS-scoped to current tenant)
- tax_year (integer, e.g. 2025)
- status: draft | ready | sending | sent | failed
- filter_type: all_contractors | all_vendors | all | selected
- documents_included (text[], list of document IDs in the package)
- created_by_name (text, display name of the user who created it)
- total_recipients (integer)
- sent_count (integer)
- failed_count (integer)
- sent_at (timestamptz, when the send was initiated)
- completed_at (timestamptz, when all sends finished)
- notes (text, optional internal notes)
- created_at, updated_at

### annual_tax_package_recipients
One record per recipient per package. Tracks the delivery lifecycle for each contractor
or vendor who receives documents. Stores the full delivery status timeline.

Columns:
- id (uuid, primary key)
- package_id (uuid, FK → annual_tax_packages)
- tenant_id (uuid, RLS-scoped)
- tax_year (integer)
- recipient_type: contractor | vendor
- recipient_name (text)
- recipient_email (text)
- company_name (text, optional)
- filing_status (text, optional — e.g. "1099-NEC Applicable")
- documents_included (text[], specific docs for this recipient)
- earnings (numeric, total earnings for the tax year)
- deliveries (integer, total delivery count)
- status: draft | ready | sent | delivered | opened | downloaded | failed
- sent_at, delivered_at, opened_at, downloaded_at (timestamptz, nullable)
- failed_reason (text, nullable, reason if delivery failed)
- resend_count (integer, default 0)
- last_resent_at (timestamptz, nullable)
- created_at, updated_at

### annual_tax_package_audit_log
Complete immutable audit trail of every action taken on annual tax packages.
Designed for compliance — cannot be updated, only inserted.

Columns:
- id (uuid, primary key)
- tenant_id (uuid, RLS-scoped)
- package_id (uuid, nullable FK → annual_tax_packages)
- recipient_id (uuid, nullable FK → annual_tax_package_recipients)
- action (text, e.g. "package_created", "package_sent", "recipient_opened")
- performed_by_name (text)
- details (jsonb, arbitrary action context)
- performed_at (timestamptz)

## Security
- RLS enabled on all three tables.
- Tenant-scoped: users can only see/modify their own tenant's data via current_tenant_id().
- Super Admin can read all records across tenants (role check in SELECT policies).
- Audit log: authenticated users can INSERT but never UPDATE or DELETE (immutable).
- No DELETE policies on any table to preserve history.

## Indexes
- Indexed on tenant_id, tax_year, status, package_id for common query patterns.
*/

-- ── annual_tax_packages ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS annual_tax_packages (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL DEFAULT current_tenant_id(),
  tax_year         integer NOT NULL,
  status           text NOT NULL DEFAULT 'draft'
                     CHECK (status IN ('draft','ready','sending','sent','failed')),
  filter_type      text NOT NULL DEFAULT 'all_contractors'
                     CHECK (filter_type IN ('all_contractors','all_vendors','all','selected')),
  documents_included text[] NOT NULL DEFAULT '{}',
  created_by_name  text NOT NULL DEFAULT '',
  total_recipients integer NOT NULL DEFAULT 0,
  sent_count       integer NOT NULL DEFAULT 0,
  failed_count     integer NOT NULL DEFAULT 0,
  sent_at          timestamptz,
  completed_at     timestamptz,
  notes            text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS annual_tax_packages_tenant_idx ON annual_tax_packages (tenant_id);
CREATE INDEX IF NOT EXISTS annual_tax_packages_year_idx   ON annual_tax_packages (tax_year);
CREATE INDEX IF NOT EXISTS annual_tax_packages_status_idx ON annual_tax_packages (status);

ALTER TABLE annual_tax_packages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_atp" ON annual_tax_packages;
CREATE POLICY "select_own_atp" ON annual_tax_packages FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_own_atp" ON annual_tax_packages;
CREATE POLICY "insert_own_atp" ON annual_tax_packages FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_own_atp" ON annual_tax_packages;
CREATE POLICY "update_own_atp" ON annual_tax_packages FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── annual_tax_package_recipients ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS annual_tax_package_recipients (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id         uuid NOT NULL REFERENCES annual_tax_packages(id) ON DELETE CASCADE,
  tenant_id          uuid NOT NULL DEFAULT current_tenant_id(),
  tax_year           integer NOT NULL,
  recipient_type     text NOT NULL CHECK (recipient_type IN ('contractor','vendor')),
  recipient_name     text NOT NULL,
  recipient_email    text NOT NULL,
  company_name       text,
  filing_status      text,
  documents_included text[] NOT NULL DEFAULT '{}',
  earnings           numeric(12,2) NOT NULL DEFAULT 0,
  deliveries         integer NOT NULL DEFAULT 0,
  status             text NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft','ready','sent','delivered','opened','downloaded','failed')),
  sent_at            timestamptz,
  delivered_at       timestamptz,
  opened_at          timestamptz,
  downloaded_at      timestamptz,
  failed_reason      text,
  resend_count       integer NOT NULL DEFAULT 0,
  last_resent_at     timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS atp_recipients_package_idx ON annual_tax_package_recipients (package_id);
CREATE INDEX IF NOT EXISTS atp_recipients_tenant_idx  ON annual_tax_package_recipients (tenant_id);
CREATE INDEX IF NOT EXISTS atp_recipients_status_idx  ON annual_tax_package_recipients (status);

ALTER TABLE annual_tax_package_recipients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_atpr" ON annual_tax_package_recipients;
CREATE POLICY "select_own_atpr" ON annual_tax_package_recipients FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_own_atpr" ON annual_tax_package_recipients;
CREATE POLICY "insert_own_atpr" ON annual_tax_package_recipients FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_own_atpr" ON annual_tax_package_recipients;
CREATE POLICY "update_own_atpr" ON annual_tax_package_recipients FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

-- ── annual_tax_package_audit_log ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS annual_tax_package_audit_log (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id        uuid NOT NULL DEFAULT current_tenant_id(),
  package_id       uuid REFERENCES annual_tax_packages(id) ON DELETE SET NULL,
  recipient_id     uuid REFERENCES annual_tax_package_recipients(id) ON DELETE SET NULL,
  action           text NOT NULL,
  performed_by_name text NOT NULL DEFAULT '',
  details          jsonb,
  performed_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS atp_audit_tenant_idx    ON annual_tax_package_audit_log (tenant_id);
CREATE INDEX IF NOT EXISTS atp_audit_package_idx   ON annual_tax_package_audit_log (package_id);
CREATE INDEX IF NOT EXISTS atp_audit_performed_idx ON annual_tax_package_audit_log (performed_at DESC);

ALTER TABLE annual_tax_package_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_atpal" ON annual_tax_package_audit_log;
CREATE POLICY "select_own_atpal" ON annual_tax_package_audit_log FOR SELECT
  TO authenticated
  USING (tenant_id = current_tenant_id() OR current_user_role() = 'super_admin');

DROP POLICY IF EXISTS "insert_own_atpal" ON annual_tax_package_audit_log;
CREATE POLICY "insert_own_atpal" ON annual_tax_package_audit_log FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = current_tenant_id());
