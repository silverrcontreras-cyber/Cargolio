/*
# Create sticky_notes table

Post-it style notes that appear below the calendar for quick personal reminders.

1. New Tables
   - `sticky_notes`
     - `id` (uuid, primary key)
     - `content` (text, the note body)
     - `position` (int, display order)
     - `created_at`, `updated_at` timestamps

2. Security
   - RLS enabled, single-tenant — anon + authenticated full CRUD.
*/

CREATE TABLE IF NOT EXISTS sticky_notes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content    text NOT NULL DEFAULT '',
  position   int  NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sticky_notes_position_idx ON sticky_notes (position);

ALTER TABLE sticky_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notes_select" ON sticky_notes;
CREATE POLICY "notes_select" ON sticky_notes FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "notes_insert" ON sticky_notes;
CREATE POLICY "notes_insert" ON sticky_notes FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "notes_update" ON sticky_notes;
CREATE POLICY "notes_update" ON sticky_notes FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "notes_delete" ON sticky_notes;
CREATE POLICY "notes_delete" ON sticky_notes FOR DELETE
  TO anon, authenticated USING (true);
