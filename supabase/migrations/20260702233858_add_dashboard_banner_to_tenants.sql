-- Add dashboard banner URL to tenants table
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS dashboard_banner_url text;

-- Create storage bucket for dashboard banners if it doesn't exist
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'dashboard-banners',
  'dashboard-banners',
  true,
  10485760, -- 10MB limit
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- RLS policies for dashboard-banners bucket
CREATE POLICY "Authenticated users can upload banners"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'dashboard-banners');

CREATE POLICY "Authenticated users can update their banners"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'dashboard-banners');

CREATE POLICY "Authenticated users can delete their banners"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'dashboard-banners');

CREATE POLICY "Anyone can view banners"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'dashboard-banners');
