-- Extend invoice_automation_rules with all new fields
ALTER TABLE invoice_automation_rules
  ADD COLUMN IF NOT EXISTS apply_to text NOT NULL DEFAULT 'all_vendors',
  -- apply_to: all_vendors | specific_vendor | vendor_group
  ADD COLUMN IF NOT EXISTS vendor_names text[] DEFAULT '{}',
  -- schedule fields (for daily/weekly/monthly triggers)
  ADD COLUMN IF NOT EXISTS schedule_time text DEFAULT '17:00',
  ADD COLUMN IF NOT EXISTS schedule_day_of_week integer DEFAULT 5,
  -- 0=Sunday, 5=Friday
  ADD COLUMN IF NOT EXISTS schedule_day_of_month integer DEFAULT 1,
  -- discount fields
  ADD COLUMN IF NOT EXISTS auto_discount_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS auto_discount_type text DEFAULT 'percentage',
  -- percentage | fixed
  ADD COLUMN IF NOT EXISTS auto_discount_value numeric(10,2) NOT NULL DEFAULT 0,
  -- late fee fields
  ADD COLUMN IF NOT EXISTS late_fee_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS late_fee_grace_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS late_fee_type text DEFAULT 'percentage',
  -- percentage | fixed
  ADD COLUMN IF NOT EXISTS late_fee_value numeric(10,2) NOT NULL DEFAULT 0,
  -- rule status (active | paused | disabled)
  ADD COLUMN IF NOT EXISTS rule_status text NOT NULL DEFAULT 'active';

-- Migrate is_active → rule_status for existing rows
UPDATE invoice_automation_rules
SET rule_status = CASE WHEN is_active THEN 'active' ELSE 'paused' END
WHERE rule_status = 'active' AND is_active = false;
