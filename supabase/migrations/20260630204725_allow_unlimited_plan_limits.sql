-- Allow NULL to represent "unlimited" on plan limits
ALTER TABLE subscription_plans
  ALTER COLUMN max_drivers DROP NOT NULL,
  ALTER COLUMN max_admins  DROP NOT NULL;

-- Set Enterprise plan to unlimited (NULL)
UPDATE subscription_plans
SET max_drivers = NULL,
    max_admins  = NULL
WHERE name = 'Enterprise';

-- Allow NULL on tenants.max_drivers if it exists (may already be nullable)
ALTER TABLE tenants
  ALTER COLUMN max_drivers DROP NOT NULL;
