/*
# Phase 2: Fix check_password_match function with correct schema

## Purpose
The pgcrypto extension is installed in the `extensions` schema, not `public`.
This migration recreates the check_password_match function with the correct
search_path so crypt() is found.

## Function: check_password_match(p_plain text, p_hash text) RETURNS boolean
- Compares a plaintext password against a stored bcrypt hash.
- Returns true if they match, false otherwise.
*/

CREATE OR REPLACE FUNCTION check_password_match(p_plain text, p_hash text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER
SET search_path = extensions, public
AS $$
  SELECT extensions.crypt($1, $2) = $2;
$$;

GRANT EXECUTE ON FUNCTION check_password_match(text, text) TO authenticated;
