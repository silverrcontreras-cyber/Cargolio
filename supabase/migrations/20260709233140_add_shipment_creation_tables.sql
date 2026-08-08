-- ── Shipment Types (configurable per tenant + system defaults) ─────────────────
CREATE TABLE IF NOT EXISTS shipment_types (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid REFERENCES tenants(id) ON DELETE CASCADE,
  name        text NOT NULL,
  icon        text NOT NULL DEFAULT 'package',
  is_system   boolean NOT NULL DEFAULT false,
  is_active   boolean NOT NULL DEFAULT true,
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

-- Seed system-level default shipment types (tenant_id = NULL means global)
INSERT INTO shipment_types (tenant_id, name, icon, is_system, position) VALUES
  (NULL, 'Envelope',       'mail',        true, 1),
  (NULL, 'Box',            'package',     true, 2),
  (NULL, 'Tote',           'shopping-bag',true, 3),
  (NULL, 'Medical',        'heart-pulse', true, 4),
  (NULL, 'Auto Parts',     'car',         true, 5),
  (NULL, 'Airport Baggage','luggage',     true, 6),
  (NULL, 'Flowers',        'flower',      true, 7),
  (NULL, 'Food',           'utensils',    true, 8),
  (NULL, 'Documents',      'file-text',   true, 9),
  (NULL, 'Custom',         'box',         true, 10)
ON CONFLICT DO NOTHING;

ALTER TABLE shipment_types ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_shipment_types" ON shipment_types FOR SELECT
  TO authenticated USING (tenant_id IS NULL OR tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));

CREATE POLICY "insert_shipment_types" ON shipment_types FOR INSERT
  TO authenticated WITH CHECK (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));

CREATE POLICY "update_shipment_types" ON shipment_types FOR UPDATE
  TO authenticated USING (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  )) WITH CHECK (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));

CREATE POLICY "delete_shipment_types" ON shipment_types FOR DELETE
  TO authenticated USING (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));

-- ── Shipment Batches ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS shipment_batches (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_by  uuid NOT NULL REFERENCES user_profiles(id),
  name        text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','submitted','cancelled')),
  shipment_count integer NOT NULL DEFAULT 0,
  submitted_at   timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE shipment_batches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_own_batches" ON shipment_batches FOR SELECT
  TO authenticated USING (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));
CREATE POLICY "insert_own_batches" ON shipment_batches FOR INSERT
  TO authenticated WITH CHECK (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));
CREATE POLICY "update_own_batches" ON shipment_batches FOR UPDATE
  TO authenticated USING (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  )) WITH CHECK (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));
CREATE POLICY "delete_own_batches" ON shipment_batches FOR DELETE
  TO authenticated USING (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));

-- ── Package Manifests ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS shipment_packages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id     uuid NOT NULL REFERENCES delivery_orders(id) ON DELETE CASCADE,
  tenant_id       uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sequence        integer NOT NULL DEFAULT 1,
  description     text NOT NULL DEFAULT '',
  quantity        integer NOT NULL DEFAULT 1,
  weight          text NOT NULL DEFAULT '',
  length          text NOT NULL DEFAULT '',
  width           text NOT NULL DEFAULT '',
  height          text NOT NULL DEFAULT '',
  notes           text NOT NULL DEFAULT '',
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE shipment_packages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_own_packages" ON shipment_packages FOR SELECT
  TO authenticated USING (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));
CREATE POLICY "insert_own_packages" ON shipment_packages FOR INSERT
  TO authenticated WITH CHECK (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));
CREATE POLICY "update_own_packages" ON shipment_packages FOR UPDATE
  TO authenticated USING (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  )) WITH CHECK (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));
CREATE POLICY "delete_own_packages" ON shipment_packages FOR DELETE
  TO authenticated USING (tenant_id IN (
    SELECT tenant_id FROM user_profiles WHERE id = auth.uid()
  ));

-- ── New columns on delivery_orders ────────────────────────────────────────────
ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS shipment_type   text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tracking_number text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pickup_notes    text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS delivery_notes  text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS batch_id        uuid REFERENCES shipment_batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_draft        boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS package_count   integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS package_mode    text NOT NULL DEFAULT 'simple'
    CHECK (package_mode IN ('simple','detailed')),
  ADD COLUMN IF NOT EXISTS submission_stage text NOT NULL DEFAULT 'draft'
    CHECK (submission_stage IN ('draft','ready','submitted'));

-- Index for batch queries
CREATE INDEX IF NOT EXISTS idx_delivery_orders_batch_id ON delivery_orders(batch_id);
CREATE INDEX IF NOT EXISTS idx_delivery_orders_submission_stage ON delivery_orders(submission_stage);
CREATE INDEX IF NOT EXISTS idx_shipment_packages_shipment_id ON shipment_packages(shipment_id);

-- ── Auto-generate tracking_number when blank ──────────────────────────────────
CREATE OR REPLACE FUNCTION generate_tracking_number()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := 'TRK';
  i int;
BEGIN
  IF NEW.tracking_number = '' THEN
    FOR i IN 1..9 LOOP
      result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
    END LOOP;
    NEW.tracking_number := result;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tracking_number ON delivery_orders;
CREATE TRIGGER trg_tracking_number
  BEFORE INSERT ON delivery_orders
  FOR EACH ROW EXECUTE FUNCTION generate_tracking_number();

-- ── Backfill tracking numbers for existing rows ───────────────────────────────
DO $$
DECLARE
  rec RECORD;
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text;
  i int;
BEGIN
  FOR rec IN SELECT id FROM delivery_orders WHERE tracking_number = '' LOOP
    result := 'TRK';
    FOR i IN 1..9 LOOP
      result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
    END LOOP;
    UPDATE delivery_orders SET tracking_number = result WHERE id = rec.id;
  END LOOP;
END;
$$;
