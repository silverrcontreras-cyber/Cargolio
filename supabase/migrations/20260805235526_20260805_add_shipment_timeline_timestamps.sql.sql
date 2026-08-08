/*
# Add Shipment Timeline Timestamps

## Summary
Adds three new timestamp columns to `delivery_orders` to complete the
shipment manifest audit trail. These are permanent records that track
when the driver arrived at pickup, arrived at delivery, and completed
delivery.

## Changes to `delivery_orders`
- `arrived_at_pickup` (timestamptz, nullable) — when the driver arrived
  at the pickup location
- `arrived_at_delivery` (timestamptz, nullable) — when the driver arrived
  at the delivery location
- `delivered_at` (timestamptz, nullable) — when the delivery was
  completed (distinct from `completed_at` which is the system completion
  timestamp)

## Existing timestamp columns (already present, for reference)
- `created_at` (timestamptz, default now()) — order creation time
- `assigned_at` (timestamptz, nullable) — when a driver was assigned
- `accepted_at` (timestamptz, nullable) — when the driver accepted
- `picked_up_at` (timestamptz, nullable) — when pickup was completed
- `completed_at` (timestamptz, nullable) — system completion time

## Security
- No new tables. New columns inherit existing RLS on `delivery_orders`.
- No new policies needed.
*/

ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS arrived_at_pickup   timestamptz,
  ADD COLUMN IF NOT EXISTS arrived_at_delivery timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_at        timestamptz;
