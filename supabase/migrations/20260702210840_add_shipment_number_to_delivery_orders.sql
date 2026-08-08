
-- Create a global sequence for shipment numbers (not per-tenant, globally unique)
CREATE SEQUENCE IF NOT EXISTS shipment_number_seq START 1;

-- Add shipment_number and is_demo columns to delivery_orders
ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS shipment_number text UNIQUE,
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

-- Backfill any existing rows that have no shipment_number
UPDATE delivery_orders
SET shipment_number = 'CGO-' || to_char(created_at, 'YYYY') || '-' || lpad(nextval('shipment_number_seq')::text, 8, '0')
WHERE shipment_number IS NULL;

-- Make it NOT NULL after backfill
ALTER TABLE delivery_orders
  ALTER COLUMN shipment_number SET NOT NULL;

-- Trigger function: auto-generate shipment_number on INSERT if not supplied
CREATE OR REPLACE FUNCTION generate_shipment_number()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.shipment_number IS NULL THEN
    NEW.shipment_number := 'CGO-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('shipment_number_seq')::text, 8, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_generate_shipment_number ON delivery_orders;
CREATE TRIGGER trg_generate_shipment_number
  BEFORE INSERT ON delivery_orders
  FOR EACH ROW EXECUTE FUNCTION generate_shipment_number();

-- Index for fast lookups / global search
CREATE INDEX IF NOT EXISTS idx_delivery_orders_shipment_number
  ON delivery_orders (shipment_number);

CREATE INDEX IF NOT EXISTS idx_delivery_orders_is_demo
  ON delivery_orders (is_demo);
