/*
# Create AI Agents Table

1. New Tables
   - `ai_agents`: Stores all AI agent definitions for the Cargolio AI platform.
     - `id` (uuid, primary key)
     - `slug` (text, unique) — machine-readable identifier used for routing/config pages
     - `name` (text) — display name shown on the card
     - `tagline` (text, nullable) — short one-liner shown under the name
     - `description` (text) — longer description shown in the card body
     - `icon_slug` (text) — icon identifier mapped to a Lucide icon in the frontend
     - `icon_color` (text) — hex color for the icon container background tint
     - `category` (text) — grouping: support, management, operations, finance, sales, marketing, security
     - `status` (text) — 'available' | 'beta' | 'coming_soon'
     - `badge_text` (text, nullable) — optional badge shown on card (e.g. "Beta")
     - `button_label` (text) — CTA button text
     - `min_role` (text) — minimum role required to configure: 'admin' or 'super_admin'
     - `position` (integer) — display order in the grid
     - `is_active` (boolean) — whether to show on the page
     - `created_at` (timestamp)

2. Security
   - RLS enabled. All authenticated users can SELECT (agents are catalog data visible to all signed-in users).
   - No INSERT/UPDATE/DELETE policies — agents are managed exclusively via migrations.

3. Seed Data
   - 11 agents seeded in display order: Support, Staff Manager, Receptionist (Beta),
     Dispatcher, Sales, Billing, Driver Coach, Route Optimizer, Operations Manager,
     Marketing Assistant, Order Analyzer.
*/

CREATE TABLE IF NOT EXISTS ai_agents (
  id          uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text    UNIQUE NOT NULL,
  name        text    NOT NULL,
  tagline     text,
  description text    NOT NULL,
  icon_slug   text    NOT NULL DEFAULT 'bot',
  icon_color  text    NOT NULL DEFAULT '#3b82f6',
  category    text    NOT NULL DEFAULT 'general',
  status      text    NOT NULL DEFAULT 'coming_soon'
    CHECK (status IN ('available', 'beta', 'coming_soon')),
  badge_text  text,
  button_label text   NOT NULL DEFAULT 'Get Started',
  min_role    text    NOT NULL DEFAULT 'admin',
  position    integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz DEFAULT now()
);

ALTER TABLE ai_agents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_agents_select_authenticated" ON ai_agents;
CREATE POLICY "ai_agents_select_authenticated" ON ai_agents
  FOR SELECT TO authenticated USING (true);

-- Seed all agents (idempotent via ON CONFLICT DO NOTHING)
INSERT INTO ai_agents
  (slug, name, tagline, description, icon_slug, icon_color, category, status, badge_text, button_label, min_role, position)
VALUES
  (
    'support-agent',
    'AI Support Agent',
    'Instant answers, zero wait time',
    'Respond to customer questions instantly, provide order updates, answer FAQs, and reduce support workload.',
    'headphones', '#3b82f6', 'support', 'available', NULL, 'Get Started', 'admin', 1
  ),
  (
    'staff-manager',
    'AI Staff Manager',
    'Performance insights at a glance',
    'Monitor employee performance, identify trends, generate reports, and recommend improvements.',
    'users', '#10b981', 'management', 'available', NULL, 'Get Started', 'admin', 2
  ),
  (
    'receptionist',
    'AI Receptionist',
    'Never miss an incoming call',
    'Answer incoming phone calls using AI, schedule deliveries, answer customer questions, and transfer calls when needed.',
    'phone-call', '#f59e0b', 'communication', 'beta', 'Beta', 'Get Started', 'admin', 3
  ),
  (
    'dispatcher',
    'AI Dispatcher',
    'Smart routing, zero manual effort',
    'Automatically assign drivers, optimize routes, reduce idle time, and dispatch deliveries using AI.',
    'navigation', '#8b5cf6', 'operations', 'coming_soon', NULL, 'Coming Soon', 'admin', 4
  ),
  (
    'sales-agent',
    'AI Sales Agent',
    'Turn leads into customers',
    'Generate quotes, follow up with leads, send proposals, and help convert new customers.',
    'trending-up', '#ef4444', 'sales', 'coming_soon', NULL, 'Coming Soon', 'admin', 5
  ),
  (
    'billing-agent',
    'AI Billing Agent',
    'Invoices on autopilot',
    'Automatically create invoices, send payment reminders, process recurring billing, and detect overdue accounts.',
    'receipt', '#06b6d4', 'finance', 'coming_soon', NULL, 'Coming Soon', 'admin', 6
  ),
  (
    'driver-coach',
    'AI Driver Coach',
    'Better drivers, better results',
    'Analyze driver performance, late deliveries, speeding, idle time, and provide coaching recommendations.',
    'truck', '#f97316', 'operations', 'coming_soon', NULL, 'Coming Soon', 'admin', 7
  ),
  (
    'route-optimizer',
    'AI Route Optimizer',
    'Live traffic, optimal routes',
    'Continuously optimize routes based on live traffic, driver availability, and delivery priorities.',
    'map-pin', '#22c55e', 'operations', 'coming_soon', NULL, 'Coming Soon', 'admin', 8
  ),
  (
    'operations-manager',
    'AI Operations Manager',
    'Full-ops visibility, always',
    'Monitor your entire delivery operation, identify bottlenecks, predict delays, and recommend improvements.',
    'activity', '#6366f1', 'management', 'coming_soon', NULL, 'Coming Soon', 'admin', 9
  ),
  (
    'marketing-assistant',
    'AI Marketing Assistant',
    'Campaigns that convert',
    'Create email campaigns, social media posts, SMS promotions, customer re-engagement campaigns, and seasonal offers.',
    'mail', '#ec4899', 'marketing', 'coming_soon', NULL, 'Coming Soon', 'admin', 10
  ),
  (
    'order-analyzer',
    'AI Order Analyzer',
    'Catch issues before they grow',
    'Detect unusual order activity, duplicate deliveries, fraud risks, and operational issues before they become problems.',
    'shield-check', '#14b8a6', 'security', 'coming_soon', NULL, 'Coming Soon', 'admin', 11
  )
ON CONFLICT (slug) DO NOTHING;
