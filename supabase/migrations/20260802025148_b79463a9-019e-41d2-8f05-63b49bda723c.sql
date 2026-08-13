-- 1) Lock down direct reads of the users table (contains access IDs, phone, login audit)
DROP POLICY IF EXISTS "users read" ON public.users;
CREATE POLICY "users no direct read" ON public.users FOR SELECT USING (false);

-- Safe, non-sensitive directory view (runs as owner, so it bypasses the deny-all policy)
DROP VIEW IF EXISTS public.users_directory;
CREATE VIEW public.users_directory AS
SELECT
  id, name, role, unit_id, is_active, is_deleted,
  perm_add, perm_add_buyer, perm_edit, perm_delete, perm_print,
  perm_excel, perm_delete_history, perm_clear_notifications, perm_issue,
  created_at, updated_at
FROM public.users;

GRANT SELECT ON public.users_directory TO anon, authenticated;
GRANT ALL ON public.users TO service_role;

-- 2) Notifications: no direct client writes (handled by the admin edge function)
DROP POLICY IF EXISTS "notifications update" ON public.notifications;
DROP POLICY IF EXISTS "notifications delete" ON public.notifications;
REVOKE UPDATE, DELETE, INSERT ON public.notifications FROM anon, authenticated;
GRANT ALL ON public.notifications TO service_role;

-- 3) Remove wide-open storage policies for the unused profile-pictures bucket
DROP POLICY IF EXISTS "Profile pictures are publicly accessible" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload profile pictures" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can update profile pictures" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can delete profile pictures" ON storage.objects;