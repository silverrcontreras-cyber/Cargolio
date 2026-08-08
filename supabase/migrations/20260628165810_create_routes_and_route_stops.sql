/*
# Route Dispatch System — routes and route_stops tables

## Purpose
Enables batch-dispatch routing: dispatchers create a Route (a collection of
delivery stops assigned as one job) and assign a qualified driver based on
vehicle capacity. Supports driver assignment, capacity enforcement, broadcast
mode, and live progress tracking.

## 1. New Tables

### routes
One record per dispatched route job.
- route_number — human-readable ID (e.g. "R-1042")
- pickup_location — warehouse or vendor start address
- status — draft → awaiting_driver → accepted / broadcast → in_progress → completed
- priority — low | medium | high | urgent
- vehicle_required — sedan | suv | van | truck
- driver_id, driver_name — assigned driver (nullable before assignment)
- driver_pay — total compensation for the full route
- estimated_time_minutes, estimated_miles — planning estimates
- total_stops, total_boxes, total_weight_lbs — route totals
- is_broadcast — true when the route is open to any qualified driver

### route_stops
One record per delivery stop within a route.
- route_id — FK to routes (cascade delete)
- stop_number — position in the optimized driving order
- delivery_address, customer_name, customer_phone
- boxes, weight_lbs
- status — pending | current | delivered | failed

## 2. Security
RLS enabled. Policies use TO anon, authenticated — single-tenant admin app.
USING (true) is intentional; data is shared within the tenant.

## 3. Seed Data
Four sample routes (awaiting driver, broadcast, in progress, completed) with
representative stops so the Route Dispatch page is populated on first load.
*/

-- ── routes ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS routes (
  id                     uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  route_number           text         UNIQUE NOT NULL,
  pickup_location        text         NOT NULL,
  status                 text         NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','awaiting_driver','broadcast','accepted','in_progress','completed','cancelled')),
  priority               text         NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low','medium','high','urgent')),
  vehicle_required       text         NOT NULL DEFAULT 'sedan',
  driver_id              text,
  driver_name            text,
  driver_pay             numeric(10,2) NOT NULL DEFAULT 0,
  estimated_time_minutes integer      NOT NULL DEFAULT 0,
  estimated_miles        numeric(8,2) NOT NULL DEFAULT 0,
  total_stops            integer      NOT NULL DEFAULT 0,
  total_boxes            integer      NOT NULL DEFAULT 0,
  total_weight_lbs       numeric(10,2) NOT NULL DEFAULT 0,
  is_broadcast           boolean      NOT NULL DEFAULT false,
  notes                  text         NOT NULL DEFAULT '',
  created_at             timestamptz  DEFAULT now(),
  updated_at             timestamptz  DEFAULT now()
);

ALTER TABLE routes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_routes" ON routes;
CREATE POLICY "anon_select_routes" ON routes FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_routes" ON routes;
CREATE POLICY "anon_insert_routes" ON routes FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_routes" ON routes;
CREATE POLICY "anon_update_routes" ON routes FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_routes" ON routes;
CREATE POLICY "anon_delete_routes" ON routes FOR DELETE TO anon, authenticated USING (true);

-- ── route_stops ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS route_stops (
  id               uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id         uuid         NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  stop_number      integer      NOT NULL,
  delivery_address text         NOT NULL,
  customer_name    text         NOT NULL DEFAULT '',
  customer_phone   text         NOT NULL DEFAULT '',
  boxes            integer      NOT NULL DEFAULT 1,
  weight_lbs       numeric(8,2) NOT NULL DEFAULT 0,
  status           text         NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','current','delivered','failed')),
  notes            text         NOT NULL DEFAULT '',
  created_at       timestamptz  DEFAULT now()
);

ALTER TABLE route_stops ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_route_stops" ON route_stops;
CREATE POLICY "anon_select_route_stops" ON route_stops FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_route_stops" ON route_stops;
CREATE POLICY "anon_insert_route_stops" ON route_stops FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_route_stops" ON route_stops;
CREATE POLICY "anon_update_route_stops" ON route_stops FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_route_stops" ON route_stops;
CREATE POLICY "anon_delete_route_stops" ON route_stops FOR DELETE TO anon, authenticated USING (true);

-- ── Seed routes ───────────────────────────────────────────────────────────────

INSERT INTO routes
  (route_number, pickup_location, status, priority, vehicle_required,
   driver_id, driver_name, driver_pay, estimated_time_minutes, estimated_miles,
   total_stops, total_boxes, total_weight_lbs, is_broadcast, notes)
VALUES
  ('R-1042', 'Central Pharmacy, 500 Mission St, San Francisco, CA',
   'awaiting_driver', 'medium', 'van',
   NULL, NULL, 100.00, 225, 61.30, 24, 52, 186.0, false,
   'Temperature-sensitive items at stops 4 and 9. Handle with care.'),

  ('R-1043', '789 Irving St, San Francisco, CA',
   'broadcast', 'high', 'van',
   NULL, NULL, 75.00, 150, 38.20, 16, 38, 142.5, true,
   'Urgent route — first qualified driver to accept gets the assignment.'),

  ('R-1041', '333 Montgomery St, San Francisco, CA',
   'in_progress', 'medium', 'suv',
   'drv2', 'Lisa Wang', 45.00, 90, 22.10, 8, 15, 45.2, false, ''),

  ('R-1040', '123 Market St, San Francisco, CA',
   'completed', 'low', 'sedan',
   'drv5', 'David Kim', 30.00, 45, 8.40, 5, 8, 12.0, false, '')

ON CONFLICT (route_number) DO NOTHING;

-- ── Seed stops ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  r1042 uuid; r1043 uuid; r1041 uuid; r1040 uuid;
BEGIN
  SELECT id INTO r1042 FROM routes WHERE route_number = 'R-1042';
  SELECT id INTO r1043 FROM routes WHERE route_number = 'R-1043';
  SELECT id INTO r1041 FROM routes WHERE route_number = 'R-1041';
  SELECT id INTO r1040 FROM routes WHERE route_number = 'R-1040';

  IF r1042 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM route_stops WHERE route_id = r1042 LIMIT 1) THEN
    INSERT INTO route_stops (route_id, stop_number, delivery_address, customer_name, customer_phone, boxes, weight_lbs, status) VALUES
      (r1042, 1,  '456 Oak Ave, SF',          'Sarah Johnson',  '+1 555-0101', 3,  8.5,  'pending'),
      (r1042, 2,  '321 Pine St, SF',           'David Park',     '+1 555-0102', 2,  5.0,  'pending'),
      (r1042, 3,  '888 Folsom St, SF',         'Emily Davis',    '+1 555-0103', 4,  12.0, 'pending'),
      (r1042, 4,  '222 Bush St, SF',           'Michael Brown',  '+1 555-0104', 2,  6.5,  'pending'),
      (r1042, 5,  '444 California St, SF',     'Jessica Lee',    '+1 555-0105', 5,  18.0, 'pending'),
      (r1042, 6,  '999 Bryant St, SF',         'Robert Taylor',  '+1 555-0106', 3,  9.0,  'pending');
  END IF;

  IF r1043 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM route_stops WHERE route_id = r1043 LIMIT 1) THEN
    INSERT INTO route_stops (route_id, stop_number, delivery_address, customer_name, customer_phone, boxes, weight_lbs, status) VALUES
      (r1043, 1,  '5678 Mission St, SF',       'Amanda White',   '+1 555-0107', 4,  14.0, 'pending'),
      (r1043, 2,  '234 Castro St, SF',         'Chris Martin',   '+1 555-0108', 2,  8.0,  'pending'),
      (r1043, 3,  '678 Haight St, SF',         'Laura Garcia',   '+1 555-0109', 5,  20.0, 'pending'),
      (r1043, 4,  '012 Judah St, SF',          'Kevin Murphy',   '+1 555-0110', 3,  11.5, 'pending'),
      (r1043, 5,  '100 Valencia St, SF',       'Tom Chen',       '+1 555-0111', 2,  7.0,  'pending');
  END IF;

  IF r1041 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM route_stops WHERE route_id = r1041 LIMIT 1) THEN
    INSERT INTO route_stops (route_id, stop_number, delivery_address, customer_name, customer_phone, boxes, weight_lbs, status) VALUES
      (r1041, 1,  '456 Oak Ave, SF',           'Sarah Johnson',  '+1 555-0101', 2,  6.0,  'delivered'),
      (r1041, 2,  '321 Pine St, SF',           'David Park',     '+1 555-0102', 2,  5.5,  'delivered'),
      (r1041, 3,  '888 Folsom St, SF',         'Emily Davis',    '+1 555-0103', 3,  9.0,  'current'),
      (r1041, 4,  '222 Bush St, SF',           'Michael Brown',  '+1 555-0104', 2,  6.0,  'pending'),
      (r1041, 5,  '444 California St, SF',     'Jessica Lee',    '+1 555-0105', 3,  8.5,  'pending');
  END IF;

  IF r1040 IS NOT NULL AND NOT EXISTS (SELECT 1 FROM route_stops WHERE route_id = r1040 LIMIT 1) THEN
    INSERT INTO route_stops (route_id, stop_number, delivery_address, customer_name, customer_phone, boxes, weight_lbs, status) VALUES
      (r1040, 1,  '456 Oak Ave, SF',           'Sarah Johnson',  '+1 555-0101', 2,  3.0,  'delivered'),
      (r1040, 2,  '321 Pine St, SF',           'David Park',     '+1 555-0102', 1,  2.0,  'delivered'),
      (r1040, 3,  '888 Folsom St, SF',         'Emily Davis',    '+1 555-0103', 2,  3.5,  'delivered'),
      (r1040, 4,  '222 Bush St, SF',           'Michael Brown',  '+1 555-0104', 2,  2.5,  'delivered'),
      (r1040, 5,  '444 California St, SF',     'Jessica Lee',    '+1 555-0105', 1,  1.0,  'delivered');
  END IF;
END $$;
