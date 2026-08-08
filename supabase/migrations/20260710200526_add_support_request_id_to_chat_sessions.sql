-- Link chat sessions to support tickets for the Support Chat feature
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS support_request_id uuid REFERENCES support_requests(id) ON DELETE SET NULL;

-- Index for fast lookup of all chat sessions tied to a support ticket
CREATE INDEX IF NOT EXISTS chat_sessions_support_request_id_idx ON chat_sessions (support_request_id);

-- Update SOURCE_LABELS used in SupportCenter: add live_chat source if not already handled
-- (this is a comment, no schema change needed — source is an unvalidated text column)
