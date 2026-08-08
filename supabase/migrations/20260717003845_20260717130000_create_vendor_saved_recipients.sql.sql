/*
# Create vendor_saved_recipients table (vendor address book)

## New Table
- `vendor_saved_recipients` — stores recipient/address-book entries that a
  vendor can reuse when creating deliveries. Each row belongs to one vendor
  profile and is isolated by RLS.

  Columns:
  - id (uuid PK)
  - vendor_id (uuid FK → vendor_profiles, cascade delete)
  - name (text) — recipient name
  - company (text, nullable) — recipient company
  - email (text, nullable)
  - phone (text, nullable)
  - address_line1 (text)
  - address_line2 (text, nullable)
  - city (text, nullable)
  - state (text, nullable)
  - postal_code (text, nullable)
  - notes (text, nullable)
  - created_at (timestamptz, default now())
  - updated_at (timestamptz, default now())

## Security
- RLS enabled.
- Vendor can only SELECT/INSERT/UPDATE/DELETE their own recipients
  (vendor_id = current_vendor_id()).
*/

CREATE TABLE IF NOT EXISTS vendor_saved_recipients (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id     uuid NOT NULL REFERENCES vendor_profiles(id) ON DELETE CASCADE,
  name          text NOT NULL,
  company       text,
  email         text,
  phone         text,
  address_line1 text NOT NULL,
  address_line2 text,
  city          text,
  state         text,
  postal_code   text,
  notes         text,
  created_at    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_vendor_saved_recipients_vendor_id
  ON vendor_saved_recipients (vendor_id);

ALTER TABLE vendor_saved_recipients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "vendor_select_recipients" ON vendor_saved_recipients;
CREATE POLICY "vendor_select_recipients"
  ON vendor_saved_recipients FOR SELECT TO authenticated
  USING (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vendor_insert_recipients" ON vendor_saved_recipients;
CREATE POLICY "vendor_insert_recipients"
  ON vendor_saved_recipients FOR INSERT TO authenticated
  WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vendor_update_recipients" ON vendor_saved_recipients;
CREATE POLICY "vendor_update_recipients"
  ON vendor_saved_recipients FOR UPDATE TO authenticated
  USING (vendor_id = current_vendor_id())
  WITH CHECK (vendor_id = current_vendor_id());

DROP POLICY IF EXISTS "vendor_delete_recipients" ON vendor_saved_recipients;
CREATE POLICY "vendor_delete_recipients"
  ON vendor_saved_recipients FOR DELETE TO authenticated
  USING (vendor_id = current_vendor_id());
