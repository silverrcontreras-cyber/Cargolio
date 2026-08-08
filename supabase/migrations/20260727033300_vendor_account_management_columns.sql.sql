/*
# Vendor Account Management — full lifecycle columns

## Purpose
Adds the columns needed to make every Vendor Account button (Send Welcome Invitation,
Resend Invitation, Send Password Reset, Suspend, Activate, Deactivate) a real,
audited, production action — not a UI mockup.

## New columns on `vendor_profiles`
- `account_status` text — lifecycle state: pending | active | suspended | inactive (default 'pending')
- `invitation_sent` boolean — whether a welcome invitation has ever been sent
- `invitation_sent_at` timestamptz — first invitation timestamp
- `last_invitation_sent_at` timestamptz — most recent resend timestamp
- `invitation_count` int — how many invitations have been sent (default 0)
- `invited_by` text — name of the admin who sent the first invitation
- `password_reset_sent_at` timestamptz — last password reset email timestamp
- `password_reset_sent_by` text — name of admin who sent the reset
- `suspended_at` timestamptz — when the vendor was last suspended
- `suspended_by` text — admin who suspended
- `activated_at` timestamptz — when the vendor was last activated
- `activated_by` text — admin who activated
- `deactivated_at` timestamptz — when the vendor was last deactivated
- `deactivated_by` text — admin who deactivated
- `last_login_at` timestamptz — vendor's most recent sign-in

## Backfill
Existing vendor rows get `account_status = 'active'` so current vendors keep access.

## Security
No RLS policy changes — existing vendor_profiles policies already scope by tenant.
*/

DO $$
BEGIN
  -- account_status
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='account_status') THEN
    ALTER TABLE vendor_profiles ADD COLUMN account_status text NOT NULL DEFAULT 'pending';
  END IF;

  -- invitation_sent
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='invitation_sent') THEN
    ALTER TABLE vendor_profiles ADD COLUMN invitation_sent boolean NOT NULL DEFAULT false;
  END IF;

  -- invitation_sent_at
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='invitation_sent_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN invitation_sent_at timestamptz;
  END IF;

  -- last_invitation_sent_at
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='last_invitation_sent_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN last_invitation_sent_at timestamptz;
  END IF;

  -- invitation_count
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='invitation_count') THEN
    ALTER TABLE vendor_profiles ADD COLUMN invitation_count int NOT NULL DEFAULT 0;
  END IF;

  -- invited_by
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='invited_by') THEN
    ALTER TABLE vendor_profiles ADD COLUMN invited_by text;
  END IF;

  -- password_reset_sent_at
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='password_reset_sent_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN password_reset_sent_at timestamptz;
  END IF;

  -- password_reset_sent_by
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='password_reset_sent_by') THEN
    ALTER TABLE vendor_profiles ADD COLUMN password_reset_sent_by text;
  END IF;

  -- suspended_at
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='suspended_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN suspended_at timestamptz;
  END IF;

  -- suspended_by
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='suspended_by') THEN
    ALTER TABLE vendor_profiles ADD COLUMN suspended_by text;
  END IF;

  -- activated_at
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='activated_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN activated_at timestamptz;
  END IF;

  -- activated_by
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='activated_by') THEN
    ALTER TABLE vendor_profiles ADD COLUMN activated_by text;
  END IF;

  -- deactivated_at
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='deactivated_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN deactivated_at timestamptz;
  END IF;

  -- deactivated_by
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='deactivated_by') THEN
    ALTER TABLE vendor_profiles ADD COLUMN deactivated_by text;
  END IF;

  -- last_login_at
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_name='vendor_profiles' AND column_name='last_login_at') THEN
    ALTER TABLE vendor_profiles ADD COLUMN last_login_at timestamptz;
  END IF;
END $$;

-- Backfill existing vendors as active so they keep access
UPDATE vendor_profiles SET account_status = 'active' WHERE account_status = 'pending' AND auth_user_id IS NOT NULL;

-- Add a CHECK constraint on account_status
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vendor_profiles_account_status_check') THEN
    ALTER TABLE vendor_profiles ADD CONSTRAINT vendor_profiles_account_status_check
      CHECK (account_status IN ('pending','active','suspended','inactive'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS vendor_profiles_account_status_idx ON vendor_profiles(account_status);
