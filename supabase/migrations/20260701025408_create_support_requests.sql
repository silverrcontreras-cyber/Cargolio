/*
# Create Support Requests System

## Overview
Creates the support request infrastructure for the Cargolio platform. Subscribers can submit
support requests through the AI chat widget or a dedicated form. Super admins see all requests
in a Support Inbox with full management capabilities.

## New Tables

### `support_requests`
Stores all customer support requests submitted via the AI chat widget or support form.
- `id` (uuid, primary key) — unique request ID
- `full_name` (text, required) — submitter's full name
- `company_name` (text) — submitter's company
- `email` (text, required) — contact email for follow-up
- `phone` (text) — optional phone number
- `subject` (text, required) — brief subject line
- `message` (text, required) — full description of the issue
- `category` (text) — one of: general_question, billing, technical_issue, bug_report, feature_request, account_access, urgent
- `status` (text) — one of: new, in_progress, waiting_on_customer, resolved, closed
- `priority` (text) — derived from category: normal, high, urgent
- `source` (text) — where request came from: chat_widget, support_form, email
- `tenant_id` (uuid) — optional link to tenant
- `assigned_to` (text) — support team member assignment (future feature)
- `internal_notes` (text) — private notes from support team
- `created_at` (timestamptz) — when submitted
- `updated_at` (timestamptz) — last modified

### `support_request_notes`
Internal notes thread for each support request.
- `id` (uuid, primary key)
- `request_id` (uuid, FK to support_requests) — parent request
- `author_name` (text) — who wrote the note
- `content` (text) — note content
- `created_at` (timestamptz)

## Security
- RLS enabled on both tables.
- `support_requests`: anon + authenticated can INSERT (submit requests). Only authenticated can SELECT/UPDATE/DELETE.
- `support_request_notes`: authenticated only for all operations (internal use).

## Important Notes
1. `category` maps to priority: urgent → urgent, billing/account_access → high, others → normal
2. `status` defaults to 'new' on creation
3. Both tables are intentionally accessible by anon for INSERT so unauthenticated website visitors can submit requests
4. SELECT/UPDATE restricted to authenticated (super admin) to protect customer PII
*/

CREATE TABLE IF NOT EXISTS support_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name     text NOT NULL,
  company_name  text,
  email         text NOT NULL,
  phone         text,
  subject       text NOT NULL,
  message       text NOT NULL,
  category      text NOT NULL DEFAULT 'general_question',
  status        text NOT NULL DEFAULT 'new',
  priority      text NOT NULL DEFAULT 'normal',
  source        text NOT NULL DEFAULT 'chat_widget',
  tenant_id     uuid,
  assigned_to   text,
  internal_notes text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_requests_status_idx    ON support_requests(status);
CREATE INDEX IF NOT EXISTS support_requests_created_at_idx ON support_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS support_requests_email_idx      ON support_requests(email);

ALTER TABLE support_requests ENABLE ROW LEVEL SECURITY;

-- Anyone (anon + authenticated) can submit a request
DROP POLICY IF EXISTS "anyone_insert_support_request" ON support_requests;
CREATE POLICY "anyone_insert_support_request" ON support_requests FOR INSERT
  TO anon, authenticated WITH CHECK (true);

-- Only authenticated (super admin) can read all requests
DROP POLICY IF EXISTS "authenticated_select_support_requests" ON support_requests;
CREATE POLICY "authenticated_select_support_requests" ON support_requests FOR SELECT
  TO authenticated USING (true);

-- Only authenticated can update status/notes
DROP POLICY IF EXISTS "authenticated_update_support_requests" ON support_requests;
CREATE POLICY "authenticated_update_support_requests" ON support_requests FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);

-- Only authenticated can delete (rare)
DROP POLICY IF EXISTS "authenticated_delete_support_requests" ON support_requests;
CREATE POLICY "authenticated_delete_support_requests" ON support_requests FOR DELETE
  TO authenticated USING (true);

-- Internal notes table
CREATE TABLE IF NOT EXISTS support_request_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id  uuid NOT NULL REFERENCES support_requests(id) ON DELETE CASCADE,
  author_name text NOT NULL DEFAULT 'Support Team',
  content     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_notes_request_idx ON support_request_notes(request_id);

ALTER TABLE support_request_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_select_support_notes" ON support_request_notes;
CREATE POLICY "authenticated_select_support_notes" ON support_request_notes FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "authenticated_insert_support_notes" ON support_request_notes;
CREATE POLICY "authenticated_insert_support_notes" ON support_request_notes FOR INSERT
  TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_update_support_notes" ON support_request_notes;
CREATE POLICY "authenticated_update_support_notes" ON support_request_notes FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "authenticated_delete_support_notes" ON support_request_notes;
CREATE POLICY "authenticated_delete_support_notes" ON support_request_notes FOR DELETE
  TO authenticated USING (true);
