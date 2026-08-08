-- Invoice Automation Rules table
CREATE TABLE IF NOT EXISTS invoice_automation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  name text NOT NULL,
  trigger_event text NOT NULL DEFAULT 'delivery_completed',
  -- trigger_event: delivery_completed | daily | weekly | monthly
  action text NOT NULL DEFAULT 'create_draft',
  -- action: create_draft | create_and_send | create_and_schedule
  group_by text NOT NULL DEFAULT 'vendor',
  -- group_by: vendor | individual | all
  send_immediately boolean NOT NULL DEFAULT false,
  send_schedule text,
  -- send_schedule: daily | weekly | monthly (if not send_immediately)
  reminder_enabled boolean NOT NULL DEFAULT true,
  reminder_days_before integer NOT NULL DEFAULT 3,
  reminder_on_due_date boolean NOT NULL DEFAULT true,
  reminder_after_due_date boolean NOT NULL DEFAULT true,
  reminder_interval_days integer NOT NULL DEFAULT 3,
  reminder_stop_on_payment boolean NOT NULL DEFAULT true,
  payment_terms text NOT NULL DEFAULT 'net_30',
  default_tax_rate numeric(5,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE invoice_automation_rules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_automation_rules" ON invoice_automation_rules FOR SELECT
  TO authenticated USING (tenant_id = current_tenant_id());
CREATE POLICY "insert_automation_rules" ON invoice_automation_rules FOR INSERT
  TO authenticated WITH CHECK (tenant_id = current_tenant_id());
CREATE POLICY "update_automation_rules" ON invoice_automation_rules FOR UPDATE
  TO authenticated USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());
CREATE POLICY "delete_automation_rules" ON invoice_automation_rules FOR DELETE
  TO authenticated USING (tenant_id = current_tenant_id());

-- Add vendor_id to delivery_orders if not present (for grouping)
ALTER TABLE delivery_orders ADD COLUMN IF NOT EXISTS vendor_id uuid;

-- Index for fast "ready to invoice" queries
CREATE INDEX IF NOT EXISTS idx_delivery_orders_invoice_status ON delivery_orders(tenant_id, invoice_status, status);
CREATE INDEX IF NOT EXISTS idx_delivery_orders_vendor ON delivery_orders(tenant_id, vendor_company, invoice_status);
