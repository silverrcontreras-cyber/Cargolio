/*
# Enterprise Session Management — Phase 4

## Overview
Implements server-side session tracking, configurable session expiration,
company security policies, and security event logging for the Cargolio
Enterprise Authentication & Identity Architecture.

## New Tables

### 1. user_sessions
Tracks every active authenticated session across devices.
- id (uuid, PK) — unique session identifier
- user_id (uuid, FK to auth.users) — the authenticated user
- tenant_id (uuid, FK to tenants, nullable) — tenant scope for super_admin
- session_token (text, unique) — JWT jti or a generated session identifier
- device_type (text) — "Desktop", "Tablet", "Mobile", "Unknown"
- browser (text) — browser name + version
- operating_system (text) — OS name + version
- location (text) — approximate "City, State/Country"
- ip_address (text) — masked IP (last octet hidden for IPv4)
- user_agent (text) — raw user-agent string
- is_current (boolean) — marked true for the calling session
- last_activity_at (timestamptz) — updated on activity pings
- expires_at (timestamptz) — computed expiration time
- revoked_at (timestamptz, nullable) — set when session is revoked
- created_at (timestamptz) — login time

### 2. security_event_log
Append-only audit trail for authentication/security events.
- id (uuid, PK)
- user_id (uuid, FK to auth.users)
- tenant_id (uuid, FK to tenants, nullable)
- event_type (text) — login, logout, session_revoked, session_expired,
  password_confirmation, session_timeout
- session_id (uuid, FK to user_sessions, nullable)
- ip_address (text)
- user_agent (text)
- details (jsonb)
- created_at (timestamptz)

## Modified Tables
- app_settings: no schema change. New keys are stored as rows:
  security_idle_timeout_minutes, security_max_session_minutes,
  security_max_concurrent_sessions, security_require_reauth
- platform_settings: no schema change. New keys:
  global_session_idle_timeout_minutes, global_session_max_lifetime_minutes

## Security (RLS)
- user_sessions: users can SELECT/INSERT/UPDATE only their own rows
  (auth.uid() = user_id). DELETE is not allowed (use UPDATE revoked_at).
- security_event_log: users can INSERT their own events and SELECT
  their own events. Super admins can SELECT all events.
- platform_settings UPDATE restricted to super_admin role.

## Important Notes
1. Session rows are soft-deleted via revoked_at to preserve audit history.
2. The is_current flag is set client-side when the session registers itself.
3. Idle timeout and max lifetime are enforced client-side and can be
   configured per-tenant (app_settings) with global defaults
   (platform_settings).
*/

-- ── user_sessions ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id       uuid REFERENCES tenants(id) ON DELETE SET NULL,
  session_token   text UNIQUE,
  device_type     text NOT NULL DEFAULT 'Unknown',
  browser         text NOT NULL DEFAULT 'Unknown',
  operating_system text NOT NULL DEFAULT 'Unknown',
  location        text,
  ip_address      text,
  user_agent      text,
  is_current      boolean NOT NULL DEFAULT false,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  expires_at      timestamptz,
  revoked_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_created_at ON user_sessions(created_at DESC);

DROP POLICY IF EXISTS "select_own_sessions" ON user_sessions;
CREATE POLICY "select_own_sessions"
  ON user_sessions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_sessions" ON user_sessions;
CREATE POLICY "insert_own_sessions"
  ON user_sessions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_sessions" ON user_sessions;
CREATE POLICY "update_own_sessions"
  ON user_sessions FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ── security_event_log ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS security_event_log (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id   uuid REFERENCES tenants(id) ON DELETE SET NULL,
  event_type  text NOT NULL,
  session_id  uuid REFERENCES user_sessions(id) ON DELETE SET NULL,
  ip_address  text,
  user_agent  text,
  details     jsonb DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE security_event_log ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_security_event_log_user_id ON security_event_log(user_id);
CREATE INDEX IF NOT EXISTS idx_security_event_log_created_at ON security_event_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_event_log_event_type ON security_event_log(event_type);

DROP POLICY IF EXISTS "insert_own_security_events" ON security_event_log;
CREATE POLICY "insert_own_security_events"
  ON security_event_log FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_security_events" ON security_event_log;
CREATE POLICY "select_own_security_events"
  ON security_event_log FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Super admins can see all security events for the Security Center
DROP POLICY IF EXISTS "super_admin_select_all_security_events" ON security_event_log;
CREATE POLICY "super_admin_select_all_security_events"
  ON security_event_log FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role = 'super_admin'
    )
  );

-- ── platform_settings: tighten UPDATE to super_admin only ──────────────────
DROP POLICY IF EXISTS "platform_settings_update" ON platform_settings;
CREATE POLICY "platform_settings_update"
  ON platform_settings FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role = 'super_admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM user_profiles
      WHERE user_profiles.id = auth.uid()
      AND user_profiles.role = 'super_admin'
    )
  );

-- ── Seed default platform session policy ──────────────────────────────────
INSERT INTO platform_settings (key, value)
VALUES
  ('global_session_idle_timeout_minutes', '30'),
  ('global_session_max_lifetime_minutes', '1440')
ON CONFLICT (key) DO NOTHING;
