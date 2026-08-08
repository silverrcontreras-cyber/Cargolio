/*
# Automation Rules & Notification Center

## Summary
Adds the automation engine and notification center infrastructure to CargoLio.

## New Tables

### automation_rules
Stores IF→THEN workflow rules per tenant. Each rule has a trigger event and
one or more actions. Rules can be enabled/disabled without deletion.

Columns:
- id, tenant_id — standard PK and tenant isolation
- name — human-readable rule name
- description — optional explanation
- trigger_event — the event type that fires this rule
  (shipment_created, driver_assigned, pickup_completed, hub_arrival,
   hub_departure, delivery_completed, exception_occurred, shipment_delayed,
   transfer_completed, barcode_scanned, return_scanned)
- trigger_conditions — optional JSONB conditions to narrow when rule fires
  (e.g. {"priority": "high"} or {"scan_type": "hub_arrival"})
- actions — JSONB array of actions to execute when triggered
  Each action: { type: string, params: object }
  Action types: create_notification, update_shipment_status, log_activity,
  set_priority, generate_label (future: send_email, send_sms, push_notification)
- active — whether the rule is currently enabled
- run_count — total number of times the rule has fired
- last_run_at — timestamp of last execution
- created_by — name of the user who created the rule
- created_at, updated_at

### system_notifications
Stores all system-generated notifications. Replaces the previous mock-only
Notifications page. Every automation rule action of type "create_notification"
inserts a row here. Notifications are tenant-scoped and can reference a shipment.

Columns:
- id, tenant_id — standard PK and tenant isolation
- title — short headline (e.g. "Delivery Completed")
- message — full notification body
- notification_type — category: shipment | driver | hub | transfer | dispatch | exception | system
- priority — low | normal | high | critical
- shipment_id — optional FK to delivery_orders (links notification to a shipment file)
- shipment_number — denormalized for display without a join
- order_number — denormalized for display without a join
- trigger_event — which automation event fired this notification
- rule_id — FK to automation_rules (which rule created this)
- rule_name — denormalized rule name
- recipient_type — who this notification is for: dispatcher | admin | driver | vendor | all
- recipient_id — optional specific user (for future targeted notifications)
- recipient_name — human-readable name
- is_read — whether the notification has been read
- read_at — when it was marked read
- metadata — JSONB for extra context (hub name, driver name, scan type, etc.)
- created_at

## Security
- RLS enabled on both tables
- Tenant-scoped CRUD policies using current_tenant_id() function
*/

-- ── automation_rules ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS automation_rules (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  description         TEXT,
  trigger_event       TEXT NOT NULL,
  trigger_conditions  JSONB NOT NULL DEFAULT '{}',
  actions             JSONB NOT NULL DEFAULT '[]',
  active              BOOLEAN NOT NULL DEFAULT true,
  run_count           INTEGER NOT NULL DEFAULT 0,
  last_run_at         TIMESTAMPTZ,
  created_by          TEXT NOT NULL DEFAULT '',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_rules_tenant    ON automation_rules(tenant_id);
CREATE INDEX IF NOT EXISTS idx_automation_rules_trigger   ON automation_rules(tenant_id, trigger_event) WHERE active = true;

ALTER TABLE automation_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_automation_rules" ON automation_rules;
CREATE POLICY "select_automation_rules" ON automation_rules FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_automation_rules" ON automation_rules;
CREATE POLICY "insert_automation_rules" ON automation_rules FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_automation_rules" ON automation_rules;
CREATE POLICY "update_automation_rules" ON automation_rules FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_automation_rules" ON automation_rules;
CREATE POLICY "delete_automation_rules" ON automation_rules FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- ── system_notifications ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS system_notifications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  message           TEXT NOT NULL DEFAULT '',
  notification_type TEXT NOT NULL DEFAULT 'system'
                      CHECK (notification_type IN ('shipment','driver','hub','transfer','dispatch','exception','system')),
  priority          TEXT NOT NULL DEFAULT 'normal'
                      CHECK (priority IN ('low','normal','high','critical')),
  shipment_id       UUID REFERENCES delivery_orders(id) ON DELETE SET NULL,
  shipment_number   TEXT NOT NULL DEFAULT '',
  order_number      TEXT NOT NULL DEFAULT '',
  trigger_event     TEXT NOT NULL DEFAULT '',
  rule_id           UUID REFERENCES automation_rules(id) ON DELETE SET NULL,
  rule_name         TEXT NOT NULL DEFAULT '',
  recipient_type    TEXT NOT NULL DEFAULT 'dispatcher'
                      CHECK (recipient_type IN ('dispatcher','admin','driver','vendor','all')),
  recipient_id      UUID,
  recipient_name    TEXT NOT NULL DEFAULT '',
  is_read           BOOLEAN NOT NULL DEFAULT false,
  read_at           TIMESTAMPTZ,
  metadata          JSONB NOT NULL DEFAULT '{}',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sys_notif_tenant      ON system_notifications(tenant_id);
CREATE INDEX IF NOT EXISTS idx_sys_notif_unread      ON system_notifications(tenant_id, is_read) WHERE is_read = false;
CREATE INDEX IF NOT EXISTS idx_sys_notif_shipment    ON system_notifications(shipment_id) WHERE shipment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sys_notif_priority    ON system_notifications(tenant_id, priority);
CREATE INDEX IF NOT EXISTS idx_sys_notif_created_at  ON system_notifications(created_at DESC);

ALTER TABLE system_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_system_notifications" ON system_notifications;
CREATE POLICY "select_system_notifications" ON system_notifications FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "insert_system_notifications" ON system_notifications;
CREATE POLICY "insert_system_notifications" ON system_notifications FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "update_system_notifications" ON system_notifications;
CREATE POLICY "update_system_notifications" ON system_notifications FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());

DROP POLICY IF EXISTS "delete_system_notifications" ON system_notifications;
CREATE POLICY "delete_system_notifications" ON system_notifications FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());
