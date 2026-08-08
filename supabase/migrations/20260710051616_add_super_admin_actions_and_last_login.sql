-- Super Admin actions audit log (separate from billing_events and company_audit_log)
CREATE TABLE IF NOT EXISTS super_admin_actions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_email text,
  action      text NOT NULL,
  target_type text,
  target_id   uuid,
  target_name text,
  details     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS super_admin_actions_created_at_idx ON super_admin_actions (created_at DESC);
CREATE INDEX IF NOT EXISTS super_admin_actions_action_idx ON super_admin_actions (action);

ALTER TABLE super_admin_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "super_admin_select_actions" ON super_admin_actions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
        AND user_profiles.role = 'super_admin'
    )
  );

CREATE POLICY "super_admin_insert_actions" ON super_admin_actions
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
        AND user_profiles.role = 'super_admin'
    )
  );

-- Add last_login_at to tenants for tracking when a tenant admin last logged in
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

-- Add paused status to subscription_status tracking (already has suspended; paused is distinct)
-- We track via billing_events event_type 'subscription_paused' / 'subscription_resumed'
-- no schema change needed for that

-- Add churn tracking: cancelled_at timestamp
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
