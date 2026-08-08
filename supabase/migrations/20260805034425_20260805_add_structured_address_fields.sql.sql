/*
# Add structured address fields to address_book

1. Purpose
   The Address Book currently stores a single free-text `address` column.
   This migration adds separate columns for street, suite, city, state, and
   ZIP so each part can be searched, filtered, labeled, and edited
   independently. The existing `address` column is preserved and will
   continue to hold the full formatted address string for display.

2. New Columns (all text, default '')
   - address_book.street  — street address (e.g. "123 Main St")
   - address_book.suite   — apt / suite / unit (optional)
   - address_book.city    — city
   - address_book.state   — U.S. state name
   - address_book.zip     — ZIP code

3. Security
   No new tables. No policy changes — existing RLS policies on address_book
   already govern all columns. No grant changes needed.
*/

ALTER TABLE address_book
  ADD COLUMN IF NOT EXISTS street text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS suite  text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS city   text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS state  text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS zip    text NOT NULL DEFAULT '';
