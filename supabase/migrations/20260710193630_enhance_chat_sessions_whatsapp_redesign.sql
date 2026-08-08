-- Add missing columns to chat_sessions for WhatsApp-style redesign
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false;
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS last_message_at timestamptz;
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS last_message_preview text;

-- Extend contact_type to include super_admin channel
ALTER TABLE chat_sessions DROP CONSTRAINT IF EXISTS chat_sessions_contact_type_check;
ALTER TABLE chat_sessions ADD CONSTRAINT chat_sessions_contact_type_check
  CHECK (contact_type IN ('visitor','vendor','driver','customer','super_admin','team_member'));

-- Add read_at tracking per session so unread count is accurate
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;

-- Index for filtering by tenant
CREATE INDEX IF NOT EXISTS chat_sessions_tenant_id_idx ON chat_sessions (tenant_id);
CREATE INDEX IF NOT EXISTS chat_sessions_is_archived_idx ON chat_sessions (is_archived);
CREATE INDEX IF NOT EXISTS chat_sessions_last_message_at_idx ON chat_sessions (last_message_at DESC NULLS LAST);

-- Function to update last_message_at on new message
CREATE OR REPLACE FUNCTION update_chat_session_last_message()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE chat_sessions
  SET
    last_message_at = NEW.created_at,
    last_message_preview = LEFT(NEW.content, 100),
    updated_at = NEW.created_at
  WHERE id = NEW.session_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_chat_session_last_message ON chat_messages;
CREATE TRIGGER trg_chat_session_last_message
  AFTER INSERT ON chat_messages
  FOR EACH ROW EXECUTE FUNCTION update_chat_session_last_message();
