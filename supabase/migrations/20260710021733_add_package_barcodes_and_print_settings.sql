/*
# Package Barcodes, QR Codes, Status + Print Settings

## Summary
Extends shipment_packages and delivery_orders with barcode/QR fields, and adds
a print_settings table for per-tenant printing configuration.

## Modified Tables
- shipment_packages: adds barcode_value, qr_value, status columns
- delivery_orders: adds master_barcode, master_qr columns

## New Tables
- print_settings: per-tenant label/document print configuration

## Security
- RLS enabled on print_settings with tenant-scoped policies
*/

-- ── Extend shipment_packages ─────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'shipment_packages' AND column_name = 'barcode_value'
  ) THEN
    ALTER TABLE shipment_packages ADD COLUMN barcode_value TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'shipment_packages' AND column_name = 'qr_value'
  ) THEN
    ALTER TABLE shipment_packages ADD COLUMN qr_value TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'shipment_packages' AND column_name = 'status'
  ) THEN
    ALTER TABLE shipment_packages
      ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'packed', 'in_transit', 'delivered', 'damaged'));
  END IF;
END $$;

-- ── Extend delivery_orders ────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'master_barcode'
  ) THEN
    ALTER TABLE delivery_orders ADD COLUMN master_barcode TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'delivery_orders' AND column_name = 'master_qr'
  ) THEN
    ALTER TABLE delivery_orders ADD COLUMN master_qr TEXT;
  END IF;
END $$;

-- ── Create print_settings ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS print_settings (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id                 UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_logo_url          TEXT,
  default_label_size        TEXT NOT NULL DEFAULT '4x6'
                              CHECK (default_label_size IN ('4x6', '3x4', '4x4')),
  default_paper_size        TEXT NOT NULL DEFAULT 'letter'
                              CHECK (default_paper_size IN ('letter', 'a4')),
  show_barcode              BOOLEAN NOT NULL DEFAULT true,
  show_qr_code              BOOLEAN NOT NULL DEFAULT true,
  show_weight               BOOLEAN NOT NULL DEFAULT true,
  show_package_details      BOOLEAN NOT NULL DEFAULT true,
  show_special_instructions BOOLEAN NOT NULL DEFAULT true,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id)
);

ALTER TABLE print_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_print_settings" ON print_settings;
CREATE POLICY "select_own_print_settings" ON print_settings FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_own_print_settings" ON print_settings;
CREATE POLICY "insert_own_print_settings" ON print_settings FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_own_print_settings" ON print_settings;
CREATE POLICY "update_own_print_settings" ON print_settings FOR UPDATE
  TO authenticated
  USING (tenant_id = current_tenant_id())
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_own_print_settings" ON print_settings;
CREATE POLICY "delete_own_print_settings" ON print_settings FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());
