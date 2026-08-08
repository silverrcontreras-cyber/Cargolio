/*
# Extend Barcode History and Package Manifest for Chain of Custody

## Summary
Adds `package_id` foreign key to `shipment_barcode_history` so individual package scans
can be linked to specific packages within a shipment. Also extends the allowed status
values on `shipment_packages` to cover return and exception scan outcomes.

## Changes

### Modified Tables
- `shipment_barcode_history`: adds `package_id` (UUID, nullable FK → shipment_packages.id)
  - Allows linking each scan event to the specific package that was scanned
  - NULL means the scan was against the master shipment barcode, not a package barcode
  - Index added for efficient lookup by package_id

- `shipment_packages.status` CHECK constraint extended to include:
  - `returned` — package came back after a return scan
  - `exception` — package flagged during an exception scan

## Security
- No new RLS policies needed; existing tenant-scoped policies on both tables remain unchanged

## Notes
1. `package_id` is nullable to preserve backward compatibility with existing scans.
2. Constraint on `shipment_packages.status` is replaced idempotently via DROP + ADD.
3. The index is created with IF NOT EXISTS for re-run safety.
*/

-- Add package_id FK to shipment_barcode_history
ALTER TABLE shipment_barcode_history
  ADD COLUMN IF NOT EXISTS package_id UUID REFERENCES shipment_packages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_barcode_history_package_id
  ON shipment_barcode_history(package_id);

-- Extend shipment_packages status CHECK to include returned + exception
ALTER TABLE shipment_packages
  DROP CONSTRAINT IF EXISTS shipment_packages_status_check;

ALTER TABLE shipment_packages
  ADD CONSTRAINT shipment_packages_status_check
  CHECK (status IN ('pending', 'packed', 'in_transit', 'delivered', 'damaged', 'returned', 'exception'));
