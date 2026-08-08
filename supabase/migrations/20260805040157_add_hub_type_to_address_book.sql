/*
# Add 'hub' type to address_book

1. Modified Tables
- `address_book` — relax the `type` CHECK constraint to also allow `'hub'`.
  Existing rows are unaffected; the new value is simply permitted going forward.

2. Notes
- No data is changed or deleted.
- RLS policies are not modified — the existing tenant-scoped policies already cover all types.
*/

ALTER TABLE address_book DROP CONSTRAINT IF EXISTS address_book_type_check;

ALTER TABLE address_book ADD CONSTRAINT address_book_type_check
  CHECK (type IN ('vendor', 'recipient', 'general', 'hub'));
