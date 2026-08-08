/*
# Add color column to sticky_notes

Allows each sticky note to have an individual color (yellow, blue, orange, purple, black, white, red).

1. Modified Tables
   - `sticky_notes` — added `color` column (text, default 'yellow')
*/

ALTER TABLE sticky_notes ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT 'yellow';
