-- Global platform-wide settings managed by Super Admin only
CREATE TABLE IF NOT EXISTS platform_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "authenticated_select_platform_settings" ON platform_settings
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "authenticated_insert_platform_settings" ON platform_settings
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "authenticated_update_platform_settings" ON platform_settings
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

INSERT INTO platform_settings (key, value) VALUES
  ('live_chat_available', 'false')
ON CONFLICT (key) DO NOTHING;
