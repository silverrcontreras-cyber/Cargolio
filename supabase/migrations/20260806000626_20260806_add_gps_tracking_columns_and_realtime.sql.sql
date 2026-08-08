/*
# Live GPS Tracking — driver_profiles GPS columns + realtime

## Summary
Adds GPS tracking columns to `driver_profiles` for live driver location:
heading, speed, accuracy, and last GPS update timestamp. Also enables
Supabase Realtime publication on `driver_profiles` and
`shipment_gps_history` so the dispatcher map updates instantly.

## Changes to `driver_profiles`
- `current_heading`  (double precision, nullable) — compass heading in degrees
- `current_speed`    (double precision, nullable) — speed in m/s from device
- `gps_accuracy`     (double precision, nullable) — GPS accuracy in meters
- `last_gps_at`      (timestamptz, nullable) — last GPS ping timestamp

## Realtime
- Enables `REPLICA IDENTITY FULL` on `driver_profiles` so realtime payloads
  include old+new row data (needed for change detection on coordinate updates).
- Adds `driver_profiles` and `shipment_gps_history` to the `supabase_realtime`
  publication if not already present.

## Security
- No new tables. New columns inherit existing RLS on `driver_profiles`.
- Drivers update their own row (existing RLS policies cover this).
- Dispatchers read all tenant drivers (existing RLS policies cover this).
*/

ALTER TABLE driver_profiles
  ADD COLUMN IF NOT EXISTS current_heading double precision,
  ADD COLUMN IF NOT EXISTS current_speed   double precision,
  ADD COLUMN IF NOT EXISTS gps_accuracy    double precision,
  ADD COLUMN IF NOT EXISTS last_gps_at      timestamptz;

-- Full replica identity so realtime payloads carry both old and new values
ALTER TABLE driver_profiles REPLICA IDENTITY FULL;
ALTER TABLE shipment_gps_history REPLICA IDENTITY FULL;

-- Ensure both tables are in the realtime publication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'driver_profiles'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE driver_profiles;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'shipment_gps_history'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE shipment_gps_history;
  END IF;
END $$;
