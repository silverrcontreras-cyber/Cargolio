/*
# Create calendar_events table

Single-tenant admin calendar for scheduling paydays, vendor payments,
reminders, memos, and general events.

1. New Tables
   - `calendar_events`
     - `id` (uuid, primary key)
     - `title` (text, required) — event name
     - `description` (text, nullable) — notes / memo body
     - `event_date` (date, required) — the day of the event
     - `start_time` (text, nullable) — HH:MM 24-hour format
     - `end_time` (text, nullable) — HH:MM 24-hour format
     - `event_type` (text, default 'general') — one of: general, payday, vendor_payment, reminder, memo
     - `vendor_name` (text, nullable) — used when event_type = vendor_payment
     - `reminder_enabled` (boolean, default false) — whether a reminder is set
     - `reminder_minutes` (int, default 30) — minutes before the event to remind
     - `created_at`, `updated_at` timestamps

2. Security
   - RLS enabled.
   - Full CRUD for both anon and authenticated roles (single-tenant dashboard, no sign-in).
*/

CREATE TABLE IF NOT EXISTS calendar_events (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title            text NOT NULL,
  description      text,
  event_date       date NOT NULL,
  start_time       text,
  end_time         text,
  event_type       text NOT NULL DEFAULT 'general',
  vendor_name      text,
  reminder_enabled boolean NOT NULL DEFAULT false,
  reminder_minutes int NOT NULL DEFAULT 30,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS calendar_events_date_idx ON calendar_events (event_date);

ALTER TABLE calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cal_select" ON calendar_events;
CREATE POLICY "cal_select" ON calendar_events FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "cal_insert" ON calendar_events;
CREATE POLICY "cal_insert" ON calendar_events FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "cal_update" ON calendar_events;
CREATE POLICY "cal_update" ON calendar_events FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "cal_delete" ON calendar_events;
CREATE POLICY "cal_delete" ON calendar_events FOR DELETE
  TO anon, authenticated USING (true);
