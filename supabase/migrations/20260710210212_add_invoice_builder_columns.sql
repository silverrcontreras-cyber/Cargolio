/*
# Invoice Builder Enhancement — Extended Invoice Columns

## Purpose
Adds new columns to the `invoices` table to support the full-featured invoice builder:
currency selection, discount type, payment schedule, T&C, signature, logo, PO number,
company contact fields, and shipment-specific fields.

## Changes to `invoices` table
1. `currency` — ISO currency code (default 'USD')
2. `discount_type` — 'fixed' or 'percentage' discount mode
3. `payment_schedule` — JSONB array of installment/milestone payment items
4. `terms_conditions` — invoice terms and conditions text
5. `signature_data` — base64 PNG data URL of authorized signature
6. `logo_url` — company logo URL override for this invoice
7. `po_number` — customer purchase order number
8. `from_email` — company email shown on invoice
9. `from_phone` — company phone shown on invoice
10. `bill_to_phone` — recipient/bill-to phone number
11. `shipment_number` — linked shipment tracking/order number
12. `service_type` — delivery service type description
13. `pickup_location` — pickup address for shipment-based invoices
14. `line_items` — JSONB array of line items (description, qty, unit_price, total)

## Safety
All changes use `IF NOT EXISTS` guards — safe to re-run idempotently.
No existing columns are dropped, renamed, or altered.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='currency') THEN
    ALTER TABLE invoices ADD COLUMN currency text NOT NULL DEFAULT 'USD';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='discount_type') THEN
    ALTER TABLE invoices ADD COLUMN discount_type text NOT NULL DEFAULT 'fixed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='payment_schedule') THEN
    ALTER TABLE invoices ADD COLUMN payment_schedule jsonb DEFAULT '[]'::jsonb;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='terms_conditions') THEN
    ALTER TABLE invoices ADD COLUMN terms_conditions text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='signature_data') THEN
    ALTER TABLE invoices ADD COLUMN signature_data text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='logo_url') THEN
    ALTER TABLE invoices ADD COLUMN logo_url text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='po_number') THEN
    ALTER TABLE invoices ADD COLUMN po_number text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='from_email') THEN
    ALTER TABLE invoices ADD COLUMN from_email text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='from_phone') THEN
    ALTER TABLE invoices ADD COLUMN from_phone text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='bill_to_phone') THEN
    ALTER TABLE invoices ADD COLUMN bill_to_phone text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='shipment_number') THEN
    ALTER TABLE invoices ADD COLUMN shipment_number text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='service_type') THEN
    ALTER TABLE invoices ADD COLUMN service_type text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='pickup_location') THEN
    ALTER TABLE invoices ADD COLUMN pickup_location text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='line_items') THEN
    ALTER TABLE invoices ADD COLUMN line_items jsonb DEFAULT '[]'::jsonb;
  END IF;
END $$;
