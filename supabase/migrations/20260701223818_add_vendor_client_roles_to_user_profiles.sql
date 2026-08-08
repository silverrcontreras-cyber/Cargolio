-- Drop the old constraint and replace it with one that includes 'vendor' and 'client'
-- 'client' was already there; adding 'vendor' and 'team_member' for completeness.
-- The check on 'customer' is not needed — customers use the 'client' role in this system.

ALTER TABLE user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_role_check;

ALTER TABLE user_profiles
  ADD CONSTRAINT user_profiles_role_check
    CHECK (role = ANY (ARRAY[
      'super_admin'::text,
      'admin'::text,
      'dispatcher'::text,
      'driver'::text,
      'client'::text,
      'vendor'::text,
      'team_member'::text
    ]));
