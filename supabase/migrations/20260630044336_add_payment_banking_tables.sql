/*
# Add Payment & Banking Tables

## Summary
Creates secure storage for driver banking info (for payroll/direct deposit) and
entity payment info (for vendor/customer billing and reimbursements).

## New Tables

### driver_banking_info
Stores bank account details for drivers, one record per driver per tenant.
- id (uuid, primary key)
- tenant_id (uuid, FK to tenants, cascade delete)
- driver_id (text, references the driver profile identifier)
- bank_name (text, nullable)
- account_holder (text, nullable)
- routing_number (text, nullable) — stored encrypted, displayed masked
- account_number (text, nullable) — stored encrypted, displayed masked
- zelle_enabled (boolean, default false)
- zelle_contact (text, nullable — email or phone)
- created_at, updated_at (timestamps)
- UNIQUE constraint on (tenant_id, driver_id)

### entity_payment_info
Stores payment preferences for vendors and customers.
- id (uuid, primary key)
- tenant_id (uuid, FK to tenants, cascade delete)
- entity_type (text, CHECK IN ('vendor', 'customer'))
- entity_id (text, references the vendor/customer record)
- preferred_method (text, default 'other')
- bank_name (text, nullable)
- routing_number (text, nullable) — masked in display
- account_number (text, nullable) — masked in display
- billing_contact (text, nullable)
- created_at, updated_at (timestamps)
- UNIQUE constraint on (tenant_id, entity_type, entity_id)

## Security
- RLS enabled on both tables
- Tenant-scoped policies: users can only access records belonging to their tenant
- Separate SELECT/INSERT/UPDATE/DELETE policies for authenticated users
*/

CREATE TABLE IF NOT EXISTS driver_banking_info (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  driver_id text NOT NULL,
  bank_name text,
  account_holder text,
  routing_number text,
  account_number text,
  zelle_enabled boolean NOT NULL DEFAULT false,
  zelle_contact text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, driver_id)
);

ALTER TABLE driver_banking_info ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_driver_banking" ON driver_banking_info;
CREATE POLICY "tenant_select_driver_banking" ON driver_banking_info FOR SELECT
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenant_insert_driver_banking" ON driver_banking_info;
CREATE POLICY "tenant_insert_driver_banking" ON driver_banking_info FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenant_update_driver_banking" ON driver_banking_info;
CREATE POLICY "tenant_update_driver_banking" ON driver_banking_info FOR UPDATE
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()))
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenant_delete_driver_banking" ON driver_banking_info;
CREATE POLICY "tenant_delete_driver_banking" ON driver_banking_info FOR DELETE
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

CREATE TABLE IF NOT EXISTS entity_payment_info (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('vendor', 'customer')),
  entity_id text NOT NULL,
  preferred_method text NOT NULL DEFAULT 'other',
  bank_name text,
  routing_number text,
  account_number text,
  billing_contact text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(tenant_id, entity_type, entity_id)
);

ALTER TABLE entity_payment_info ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_select_entity_payment" ON entity_payment_info;
CREATE POLICY "tenant_select_entity_payment" ON entity_payment_info FOR SELECT
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenant_insert_entity_payment" ON entity_payment_info;
CREATE POLICY "tenant_insert_entity_payment" ON entity_payment_info FOR INSERT
  TO authenticated
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenant_update_entity_payment" ON entity_payment_info;
CREATE POLICY "tenant_update_entity_payment" ON entity_payment_info FOR UPDATE
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()))
  WITH CHECK (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "tenant_delete_entity_payment" ON entity_payment_info;
CREATE POLICY "tenant_delete_entity_payment" ON entity_payment_info FOR DELETE
  TO authenticated
  USING (tenant_id = (SELECT tenant_id FROM user_profiles WHERE id = auth.uid()));
