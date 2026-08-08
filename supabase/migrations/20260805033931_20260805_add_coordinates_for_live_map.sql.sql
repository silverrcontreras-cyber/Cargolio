/*
# Add GPS coordinates for live operations map

1. Purpose
   The Dashboard "Live Operations Map" currently shows no markers because the
   `delivery_orders` and `driver_profiles` tables have no latitude/longitude
   columns. This migration adds nullable coordinate columns so that shipments
   and drivers can be plotted on the map in real time.

2. New Columns
   - `delivery_orders.pickup_lat`  (double precision, nullable) — pickup latitude
   - `delivery_orders.pickup_lng`  (double precision, nullable) — pickup longitude
   - `delivery_orders.delivery_lat` (double precision, nullable) — delivery latitude
   - `delivery_orders.delivery_lng` (double precision, nullable) — delivery longitude
   - `driver_profiles.current_lat` (double precision, nullable) — driver's current latitude
   - `driver_profiles.current_lng` (double precision, nullable) — driver's current longitude

   All columns are nullable so existing rows are unaffected. When coordinates
   are present the Dashboard map will display markers; when absent the map
   simply omits that marker (existing behavior preserved).

3. Security
   No new tables. No policy changes — existing RLS policies on delivery_orders
   and driver_profiles already govern access to all columns including the new
   ones. No changes to SELECT/INSERT/UPDATE/DELETE grants are needed.
*/

ALTER TABLE delivery_orders
  ADD COLUMN IF NOT EXISTS pickup_lat double precision,
  ADD COLUMN IF NOT EXISTS pickup_lng double precision,
  ADD COLUMN IF NOT EXISTS delivery_lat double precision,
  ADD COLUMN IF NOT EXISTS delivery_lng double precision;

ALTER TABLE driver_profiles
  ADD COLUMN IF NOT EXISTS current_lat double precision,
  ADD COLUMN IF NOT EXISTS current_lng double precision;
