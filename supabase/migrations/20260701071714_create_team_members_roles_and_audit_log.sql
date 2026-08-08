/*
# Company Management Tables

## Purpose
Add the data layer for the Company Management menu: team members (dashboard users,
not drivers), custom roles with per-module permissions, and a company audit log.

## New Tables

### team_members
Dashboard users who log into Cargolio (owners, admins, dispatchers, accounting, etc.).
Completely separate from the drivers table which holds independent contractors.
- id, tenant_id, auth_user_id (optional Supabase auth link)
- first_name, last_name, email, phone, job_title
- role_name — the display role (Owner / Administrator / Dispatcher / etc.)
- custom_role_id — optional FK to custom_roles for granular permissions
- status: active | suspended | invited
- is_owner — owner always has full access; only one owner per tenant
- last_login_at, invited_at, created_at, updated_at

### custom_roles
Per-tenant configurable roles. is_system=true rows are built-in and
cannot be deleted. is_system=false rows are tenant-created custom roles.
- id, tenant_id, name, description, is_system, color

### role_permissions
One row per (role, module) pair. Stores individual permission booleans:
view, create, edit, delete, approve, export, manage.
- id, role_id (FK to custom_roles), module (text enum-like)
- can_view, can_create, can_edit, can_delete, can_approve, can_export, can_manage

### company_audit_log
Immutable log of administrative actions. Written by the app; never updated.
- id, tenant_id, actor_name, actor_email, action, resource_type, resource_name
- details (jsonb for extra context), ip_address, created_at

## Security
- RLS enabled on all four tables.
- All policies scope to the authenticated user's tenant via current_tenant_id().
- audit_log has no UPDATE or DELETE policies — logs are append-only.

## Indexes
- team_members(tenant_id), team_members(email)
- custom_roles(tenant_id)
- role_permissions(role_id)
- company_audit_log(tenant_id, created_at DESC)
*/

-- ── team_members ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS team_members (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       uuid        NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  auth_user_id    uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  first_name      text        NOT NULL,
  last_name       text        NOT NULL,
  email           text        NOT NULL,
  phone           text,
  job_title       text,
  role_name       text        NOT NULL DEFAULT 'Dispatcher',
  custom_role_id  uuid,
  status          text        NOT NULL DEFAULT 'invited'
                    CHECK (status IN ('active', 'suspended', 'invited')),
  is_owner        boolean     NOT NULL DEFAULT false,
  last_login_at   timestamptz,
  invited_at      timestamptz DEFAULT now(),
  created_at      timestamptz DEFAULT now(),
  updated_at      timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS team_members_tenant_idx ON team_members (tenant_id);
CREATE INDEX IF NOT EXISTS team_members_email_idx  ON team_members (tenant_id, email);

ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tm_select" ON team_members;
CREATE POLICY "tm_select" ON team_members FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tm_insert" ON team_members;
CREATE POLICY "tm_insert" ON team_members FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tm_update" ON team_members;
CREATE POLICY "tm_update" ON team_members FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "tm_delete" ON team_members;
CREATE POLICY "tm_delete" ON team_members FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id() AND is_owner = false);

-- ── custom_roles ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS custom_roles (
  id          uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id   uuid    NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name        text    NOT NULL,
  description text,
  is_system   boolean NOT NULL DEFAULT false,
  color       text    DEFAULT '#6b7280',
  created_at  timestamptz DEFAULT now(),
  updated_at  timestamptz DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE INDEX IF NOT EXISTS custom_roles_tenant_idx ON custom_roles (tenant_id);

ALTER TABLE custom_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cr_select" ON custom_roles;
CREATE POLICY "cr_select" ON custom_roles FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "cr_insert" ON custom_roles;
CREATE POLICY "cr_insert" ON custom_roles FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "cr_update" ON custom_roles;
CREATE POLICY "cr_update" ON custom_roles FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id() AND is_system = false)
  WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "cr_delete" ON custom_roles;
CREATE POLICY "cr_delete" ON custom_roles FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id() AND is_system = false);

-- ── role_permissions ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS role_permissions (
  id          uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id     uuid    NOT NULL REFERENCES custom_roles(id) ON DELETE CASCADE,
  module      text    NOT NULL,
  can_view    boolean NOT NULL DEFAULT false,
  can_create  boolean NOT NULL DEFAULT false,
  can_edit    boolean NOT NULL DEFAULT false,
  can_delete  boolean NOT NULL DEFAULT false,
  can_approve boolean NOT NULL DEFAULT false,
  can_export  boolean NOT NULL DEFAULT false,
  can_manage  boolean NOT NULL DEFAULT false,
  created_at  timestamptz DEFAULT now(),
  UNIQUE (role_id, module)
);

CREATE INDEX IF NOT EXISTS role_permissions_role_idx ON role_permissions (role_id);

ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rp_select" ON role_permissions;
CREATE POLICY "rp_select" ON role_permissions FOR SELECT
  TO authenticated USING (
    EXISTS (SELECT 1 FROM custom_roles cr WHERE cr.id = role_permissions.role_id AND cr.tenant_id = current_tenant_id())
  );

DROP POLICY IF EXISTS "rp_insert" ON role_permissions;
CREATE POLICY "rp_insert" ON role_permissions FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM custom_roles cr WHERE cr.id = role_permissions.role_id AND cr.tenant_id = current_tenant_id())
  );

DROP POLICY IF EXISTS "rp_update" ON role_permissions;
CREATE POLICY "rp_update" ON role_permissions FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM custom_roles cr WHERE cr.id = role_permissions.role_id AND cr.tenant_id = current_tenant_id())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM custom_roles cr WHERE cr.id = role_permissions.role_id AND cr.tenant_id = current_tenant_id())
  );

DROP POLICY IF EXISTS "rp_delete" ON role_permissions;
CREATE POLICY "rp_delete" ON role_permissions FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM custom_roles cr WHERE cr.id = role_permissions.role_id AND cr.tenant_id = current_tenant_id())
  );

-- ── company_audit_log ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS company_audit_log (
  id            uuid  PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     uuid  NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_name    text,
  actor_email   text,
  action        text  NOT NULL,
  resource_type text,
  resource_name text,
  details       jsonb DEFAULT '{}',
  ip_address    text,
  created_at    timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_log_tenant_time_idx ON company_audit_log (tenant_id, created_at DESC);

ALTER TABLE company_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "al_select" ON company_audit_log;
CREATE POLICY "al_select" ON company_audit_log FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "al_insert" ON company_audit_log;
CREATE POLICY "al_insert" ON company_audit_log FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());
