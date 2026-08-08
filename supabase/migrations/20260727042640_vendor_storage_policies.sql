/*
# Storage policies for vendor documents and logos

1. vendor-documents bucket (private)
- Authenticated users can upload, read, and delete files
2. vendor-logos bucket (public)
- Authenticated users can upload and delete; anyone can read (public URLs)
*/

-- vendor-documents policies
DROP POLICY IF EXISTS "auth_upload_vendor_docs" ON storage.objects;
CREATE POLICY "auth_upload_vendor_docs" ON storage.objects FOR INSERT
  TO authenticated WITH CHECK (bucket_id = 'vendor-documents');

DROP POLICY IF EXISTS "auth_read_vendor_docs" ON storage.objects;
CREATE POLICY "auth_read_vendor_docs" ON storage.objects FOR SELECT
  TO authenticated USING (bucket_id = 'vendor-documents');

DROP POLICY IF EXISTS "auth_delete_vendor_docs" ON storage.objects;
CREATE POLICY "auth_delete_vendor_docs" ON storage.objects FOR DELETE
  TO authenticated USING (bucket_id = 'vendor-documents');

-- vendor-logos policies
DROP POLICY IF EXISTS "auth_upload_vendor_logos" ON storage.objects;
CREATE POLICY "auth_upload_vendor_logos" ON storage.objects FOR INSERT
  TO authenticated WITH CHECK (bucket_id = 'vendor-logos');

DROP POLICY IF EXISTS "public_read_vendor_logos" ON storage.objects;
CREATE POLICY "public_read_vendor_logos" ON storage.objects FOR SELECT
  TO anon, authenticated USING (bucket_id = 'vendor-logos');

DROP POLICY IF EXISTS "auth_delete_vendor_logos" ON storage.objects;
CREATE POLICY "auth_delete_vendor_logos" ON storage.objects FOR DELETE
  TO authenticated USING (bucket_id = 'vendor-logos');