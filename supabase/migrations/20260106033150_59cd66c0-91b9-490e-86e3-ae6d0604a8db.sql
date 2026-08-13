-- Create storage bucket for profile pictures
INSERT INTO storage.buckets (id, name, public)
VALUES ('profile-pictures', 'profile-pictures', true)
ON CONFLICT (id) DO NOTHING;

-- Allow public access to read profile pictures
CREATE POLICY "profile_pictures_public_read"
ON storage.objects
FOR SELECT
USING (bucket_id = 'profile-pictures');

-- Allow anyone to upload profile pictures
CREATE POLICY "profile_pictures_insert"
ON storage.objects
FOR INSERT
WITH CHECK (bucket_id = 'profile-pictures');

-- Allow anyone to update their profile pictures
CREATE POLICY "profile_pictures_update"
ON storage.objects
FOR UPDATE
USING (bucket_id = 'profile-pictures');

-- Allow anyone to delete profile pictures
CREATE POLICY "profile_pictures_delete"
ON storage.objects
FOR DELETE
USING (bucket_id = 'profile-pictures');