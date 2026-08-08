/*
# Add arrived_pickup_at and arrived_delivery_at columns

1. New Columns on `delivery_orders`
- `arrived_pickup_at` (timestamptz, nullable) — timestamp when the driver arrived at the pickup location
- `arrived_delivery_at` (timestamptz, nullable) — timestamp when the driver arrived at the delivery location

These complete the Shipment Timeline event chain:
  Order Received → Assigned → Accepted → Arrived at Pickup → Pickup Completed → Arrived at Delivery → Delivery Completed → Shipment Closed

2. Notes
- Both columns are nullable and have no default — existing rows are unaffected.
- No RLS policy changes needed; the columns are read/written through existing delivery_orders policies.
*/

ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS arrived_pickup_at timestamptz;

ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS arrived_delivery_at timestamptz;
