ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS setup_wizard_step    integer NOT NULL DEFAULT 0;
