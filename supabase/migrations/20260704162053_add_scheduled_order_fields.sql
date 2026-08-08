/*
# Scheduled Orders — Delivery Order Enhancement

## Summary
Extends `delivery_orders` with all fields needed to support scheduled deliveries,
calendar integration, and the full order detail panel shown when clicking a calendar event.

## Changes to `delivery_orders`
### New scheduling columns
- `scheduled_at` (timestamptz, nullable) — pickup date and time the order is scheduled for; when set the order is treated as a "Scheduled Order"
- `deliver_by` (timestamptz, nullable) — delivery deadline / "deliver by" timestamp
- `estimated_delivery` (text) — human-readable estimated delivery window (e.g. "2–4 hours")

### New pickup / vendor columns
- `vendor_company` (text) — vendor company name for the pickup
- `pickup_contact_name` (text) — contact person at pickup location
- `pickup_contact_phone` (text) — pickup contact phone
- `pickup_contact_email` (text) — pickup contact email

### New delivery / recipient columns
- `recipient_name` (text) — recipient display name (may differ from customer_name)
- `recipient_phone` (text) — recipient phone
- `recipient_email` (text) — recipient email
- `text_tracking_enabled` (boolean, default false) — whether to text the recipient the tracking number

### New shipment detail columns
- `item_description` (text) — what is being shipped
- `package_size` (text, default 'medium') — Small | Medium | Large | XL | Pallet
- `weight` (text) — package weight with unit (e.g. "12 lbs")
- `quantity` (integer, default 1) — number of packages
- `special_instructions` (text) — special handling instructions
- `attachment_url` (text, nullable) — optional photo or document URL

### New operational columns
- `customer_notes` (text) — notes visible to customer
- `internal_notes` (text) — dispatcher-only internal notes
- `priority` (text, default 'normal') — Normal | Rush | Critical

## Changes to status CHECK constraint
Drops and recreates the status constraint to include 'scheduled', 'in_transit',
'delivered', 'attempted', and 'failed' in addition to the original values.
This aligns with the status filters already used in Dashboard.tsx.

## Changes to `calendar_events`
- Adds `delivery_order_id` (uuid, nullable, FK → delivery_orders) so calendar events
  can be linked to a specific delivery order for real-time cross-referencing.
- Adds 'delivery' to the event_type CHECK constraint.

## Security
- No new tables, no new RLS policies needed.
- New columns inherit existing table-level RLS on `delivery_orders` and `calendar_events`.
*/

-- ── delivery_orders: new columns ─────────────────────────────────────────────

ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS scheduled_at          timestamptz,
  ADD COLUMN IF NOT EXISTS deliver_by            timestamptz,
  ADD COLUMN IF NOT EXISTS estimated_delivery    text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS vendor_company        text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pickup_contact_name   text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pickup_contact_phone  text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS pickup_contact_email  text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS recipient_name        text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS recipient_phone       text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS recipient_email       text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS text_tracking_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS item_description      text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS package_size          text NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS weight                text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS quantity              integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS special_instructions  text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS attachment_url        text,
  ADD COLUMN IF NOT EXISTS customer_notes        text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS internal_notes        text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS priority              text NOT NULL DEFAULT 'normal';

-- ── delivery_orders: expand status CHECK constraint ──────────────────────────
-- Drop the old constraint (name matches what create_core_operational_tables.sql created)
ALTER TABLE delivery_orders DROP CONSTRAINT IF EXISTS delivery_orders_status_check;
ALTER TABLE delivery_orders ADD CONSTRAINT delivery_orders_status_check
  CHECK (status IN (
    'new', 'pending', 'scheduled', 'active', 'in_transit',
    'attempted', 'delivered', 'completed', 'cancelled', 'failed'
  ));

-- Indexes for common scheduled-order queries
CREATE INDEX IF NOT EXISTS idx_delivery_orders_scheduled_at
  ON delivery_orders (scheduled_at)
  WHERE scheduled_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_orders_status
  ON delivery_orders (status, tenant_id);

-- ── calendar_events: link to delivery orders ─────────────────────────────────
ALTER TABLE calendar_events
  ADD COLUMN IF NOT EXISTS delivery_order_id uuid REFERENCES delivery_orders(id) ON DELETE SET NULL;

-- Expand the event_type constraint to allow 'delivery'
ALTER TABLE calendar_events DROP CONSTRAINT IF EXISTS calendar_events_event_type_check;
ALTER TABLE calendar_events ADD CONSTRAINT calendar_events_event_type_check
  CHECK (event_type IN ('general', 'payday', 'vendor_payment', 'reminder', 'memo', 'delivery'));
