/*
# Expand Driver Profile to Complete Driver Record

1. New Columns on `driver_profiles`
   - `first_name` (text) — driver's first name, stored separately from full_name
   - `last_name` (text) — driver's last name, stored separately from full_name
   - `license_front_url` (text) — data URL for driver's license front photo
   - `license_back_url` (text) — data URL for driver's license back photo
   - `vehicle_registration_url` (text) — data URL for vehicle registration document
   - `insurance_card_url` (text) — data URL for insurance card photo
   - `vehicle_photo_front_url` (text) — data URL for front vehicle photo
   - `vehicle_photo_rear_url` (text) — data URL for rear vehicle photo
   - `vehicle_photo_left_url` (text) — data URL for left-side vehicle photo
   - `vehicle_photo_right_url` (text) — data URL for right-side vehicle photo

2. Security
   - No policy changes — existing `dp_*` policies on `driver_profiles` already grant
     full CRUD to `anon` and `authenticated` roles, and new columns inherit those
     table-level policies automatically.

3. Notes
   - All new columns are nullable text fields that store base64 data URLs (same pattern
     as the existing `photo_url` and `vehicle_photo_url` columns).
   - `first_name` and `last_name` default to empty string so existing rows are not
     affected. `full_name` remains the canonical display name; first/last are
     supplementary fields for the detailed profile view.
*/

ALTER TABLE driver_profiles
  ADD COLUMN IF NOT EXISTS first_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS license_front_url text,
  ADD COLUMN IF NOT EXISTS license_back_url text,
  ADD COLUMN IF NOT EXISTS vehicle_registration_url text,
  ADD COLUMN IF NOT EXISTS insurance_card_url text,
  ADD COLUMN IF NOT EXISTS vehicle_photo_front_url text,
  ADD COLUMN IF NOT EXISTS vehicle_photo_rear_url text,
  ADD COLUMN IF NOT EXISTS vehicle_photo_left_url text,
  ADD COLUMN IF NOT EXISTS vehicle_photo_right_url text;
