-- Ensure vendor_profiles has a company column (it should already exist from earlier migrations)
ALTER TABLE vendor_profiles ADD COLUMN IF NOT EXISTS company text;

-- Add contact_phone to chat_sessions so vendor phone is searchable
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS contact_phone text;

-- Index to speed up vendor session lookups by ref_id + tenant
CREATE INDEX IF NOT EXISTS chat_sessions_contact_ref_tenant_idx
  ON chat_sessions(contact_ref_id, tenant_id)
  WHERE contact_ref_id IS NOT NULL;
