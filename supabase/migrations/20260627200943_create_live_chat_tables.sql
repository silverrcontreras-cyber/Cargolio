/*
# Create Live Chat Tables

Adds chat_sessions and chat_messages for the Live Chat module.
Supports both the website AI widget (anon) and admin dashboard.
All policies use TO anon, authenticated — no sign-in required.
Seeds 6 demo conversations across vendor/driver/customer/visitor types.
*/

-- chat_sessions
CREATE TABLE IF NOT EXISTS chat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_type text NOT NULL DEFAULT 'visitor' CHECK (contact_type IN ('visitor', 'vendor', 'driver', 'customer')),
  contact_name text NOT NULL DEFAULT 'Website Visitor',
  contact_email text,
  contact_ref_id text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'waiting', 'resolved', 'transferred')),
  subject text NOT NULL DEFAULT 'New Conversation',
  assigned_agent text,
  unread_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- chat_messages
CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('user', 'ai', 'agent')),
  sender_name text NOT NULL,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS chat_messages_session_id_idx ON chat_messages(session_id);
CREATE INDEX IF NOT EXISTS chat_sessions_contact_type_idx ON chat_sessions(contact_type);
CREATE INDEX IF NOT EXISTS chat_sessions_updated_at_idx ON chat_sessions(updated_at DESC);

-- RLS
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chat_sessions_select" ON chat_sessions;
CREATE POLICY "chat_sessions_select" ON chat_sessions FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "chat_sessions_insert" ON chat_sessions;
CREATE POLICY "chat_sessions_insert" ON chat_sessions FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "chat_sessions_update" ON chat_sessions;
CREATE POLICY "chat_sessions_update" ON chat_sessions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "chat_sessions_delete" ON chat_sessions;
CREATE POLICY "chat_sessions_delete" ON chat_sessions FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "chat_messages_select" ON chat_messages;
CREATE POLICY "chat_messages_select" ON chat_messages FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "chat_messages_insert" ON chat_messages;
CREATE POLICY "chat_messages_insert" ON chat_messages FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "chat_messages_update" ON chat_messages;
CREATE POLICY "chat_messages_update" ON chat_messages FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "chat_messages_delete" ON chat_messages;
CREATE POLICY "chat_messages_delete" ON chat_messages FOR DELETE TO anon, authenticated USING (true);

-- Seed demo data only if empty
DO $$
DECLARE
  s1 uuid := gen_random_uuid();
  s2 uuid := gen_random_uuid();
  s3 uuid := gen_random_uuid();
  s4 uuid := gen_random_uuid();
  s5 uuid := gen_random_uuid();
  s6 uuid := gen_random_uuid();
BEGIN
  IF (SELECT COUNT(*) FROM chat_sessions) = 0 THEN

    INSERT INTO chat_sessions (id, contact_type, contact_name, contact_email, contact_ref_id, status, subject, unread_count, updated_at) VALUES
      (s1, 'vendor',   'QuickMart SF',   'orders@quickmartsf.com', 'v1',   'active',      'Pricing inquiry for bulk orders',        2, now() - interval '2 minutes'),
      (s2, 'driver',   'Mike Chen',      'mike.chen@cargolio.com', 'drv1', 'active',      'Pay schedule question',                  1, now() - interval '8 minutes'),
      (s3, 'customer', 'Sarah Johnson',  'sarah.j@email.com',      'c1',   'waiting',     'Where is my delivery CGO-782341?',       0, now() - interval '15 minutes'),
      (s4, 'vendor',   'BurgerHub',      'support@burgerhub.com',  'v2',   'active',      'New delivery area request',              3, now() - interval '30 minutes'),
      (s5, 'customer', 'David Park',     'david.park@email.com',   'c2',   'resolved',    'Refund request for damaged order',       0, now() - interval '1 hour'),
      (s6, 'visitor',  'Website Visitor','',                        null,   'transferred', 'Asking about vendor sign-up',            0, now() - interval '2 hours');

    INSERT INTO chat_messages (session_id, sender_type, sender_name, content, created_at) VALUES
      (s1,'user', 'QuickMart SF', 'Hi, we process around 150 orders per day. Do you have volume pricing?', now() - interval '10 minutes'),
      (s1,'agent','CargoLio',     'Hello! Yes, we offer volume discounts for high-frequency vendors. For 150+ daily deliveries we can set up a custom contract. What delivery zones do you need?', now() - interval '8 minutes'),
      (s1,'user', 'QuickMart SF', 'We mainly cover downtown SF and Mission District. Sometimes the East Bay.', now() - interval '5 minutes'),
      (s1,'user', 'QuickMart SF', 'Also, what is the turnaround time for rush deliveries?', now() - interval '2 minutes'),
      (s2,'user', 'Mike Chen',    'Hey, when does the weekly pay get processed? I haven''t seen it hit my account.', now() - interval '12 minutes'),
      (s2,'agent','CargoLio',     'Hi Mike! Payouts are processed every Friday by 5pm. Deliveries through Thursday midnight are included.', now() - interval '10 minutes'),
      (s2,'user', 'Mike Chen',    'Thanks. Also my airport bonus for the Tuesday run wasn''t included.', now() - interval '8 minutes'),
      (s3,'user', 'Sarah Johnson','Hi, I have been waiting for my delivery CGO-782341 for 3 hours. Where is it?', now() - interval '20 minutes'),
      (s3,'agent','CargoLio',     'Hi Sarah! Your order is in transit with Mike Chen — about 2.4 miles away. ETA ~18 minutes.', now() - interval '18 minutes'),
      (s3,'user', 'Sarah Johnson','Thank you! Will he call when he arrives?', now() - interval '15 minutes'),
      (s3,'agent','CargoLio',     'Yes, the driver will call 5 minutes before arrival.', now() - interval '15 minutes'),
      (s4,'user', 'BurgerHub',    'We want to start delivering to Oakland. Is that covered?', now() - interval '45 minutes'),
      (s4,'agent','CargoLio',     'Great news! Oakland is in our Zone B coverage at $35/delivery or custom contract.', now() - interval '40 minutes'),
      (s4,'user', 'BurgerHub',    'Perfect. How do we add that to our account?', now() - interval '35 minutes'),
      (s4,'user', 'BurgerHub',    'Also do you cover weekends?', now() - interval '30 minutes'),
      (s5,'user', 'David Park',   'My last order arrived damaged. I need a refund.', now() - interval '2 hours'),
      (s5,'agent','CargoLio',     'So sorry David. Can you share a photo? We will process a full refund immediately.', now() - interval '1 hour 50 minutes'),
      (s5,'user', 'David Park',   'I sent the photos to your email.', now() - interval '1 hour 40 minutes'),
      (s5,'agent','CargoLio',     'Refund of $18.75 processed — will appear in 3-5 business days. Sorry for the inconvenience!', now() - interval '1 hour'),
      (s6,'ai',   'CargoLio AI',  'Hi! I am the CargoLio assistant. How can I help you today?', now() - interval '3 hours'),
      (s6,'user', 'Visitor',      'I run a restaurant and want to use your delivery service. How do I sign up?', now() - interval '2 hours 55 minutes'),
      (s6,'ai',   'CargoLio AI',  'Vendor sign-up is easy — provide your business name, address, and contact details. Reviews take 1-2 business days. Want me to connect you with a sales rep?', now() - interval '2 hours 54 minutes'),
      (s6,'user', 'Visitor',      'Yes please connect me to someone.', now() - interval '2 hours 30 minutes'),
      (s6,'ai',   'CargoLio AI',  'Transferring you to a sales representative now. Please hold.', now() - interval '2 hours 29 minutes');

  END IF;
END $$;
