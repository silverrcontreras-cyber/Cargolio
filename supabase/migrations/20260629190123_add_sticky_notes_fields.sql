/*
# Add fields to sticky_notes

Adds title, pin, priority, and author tracking to support
the full-featured dispatcher notes panel.

1. Modified Tables
   - `sticky_notes`
     - `title` (text, nullable) — optional note heading
     - `is_pinned` (boolean, default false) — pinned notes sort to top
     - `created_by` (uuid, nullable) — references auth.users(id)
     - `priority` (text, nullable) — 'high' | 'medium' | 'low' | null

2. Notes
   - All columns use IF NOT EXISTS to be safe to re-run.
   - RLS policies are already in place from prior migration (multi-tenant).
*/

ALTER TABLE sticky_notes ADD COLUMN IF NOT EXISTS title      text;
ALTER TABLE sticky_notes ADD COLUMN IF NOT EXISTS is_pinned  boolean NOT NULL DEFAULT false;
ALTER TABLE sticky_notes ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE sticky_notes ADD COLUMN IF NOT EXISTS priority   text CHECK (priority IN ('high','medium','low'));

CREATE INDEX IF NOT EXISTS sticky_notes_pinned_idx    ON sticky_notes(is_pinned);
CREATE INDEX IF NOT EXISTS sticky_notes_created_by_idx ON sticky_notes(created_by);
