-- 1. Remove the fully-permissive public read policies
DROP POLICY IF EXISTS "activity_log read" ON public.activity_log;
DROP POLICY IF EXISTS "buyers read" ON public.buyers;
DROP POLICY IF EXISTS "carton_entries read" ON public.carton_entries;
DROP POLICY IF EXISTS "carton_rows read" ON public.carton_rows;
DROP POLICY IF EXISTS "notifications read" ON public.notifications;
DROP POLICY IF EXISTS "units read" ON public.units;
DROP POLICY IF EXISTS "user_buyers read" ON public.user_buyers;
DROP POLICY IF EXISTS "users no direct read" ON public.users;

-- 2. Ensure RLS is on everywhere (default deny with no policies)
ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carton_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carton_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- 3. Revoke all browser-key access. Data is only reachable through the
--    server-side authorised edge function (service role).
REVOKE ALL ON public.activity_log FROM anon, authenticated;
REVOKE ALL ON public.buyers FROM anon, authenticated;
REVOKE ALL ON public.carton_entries FROM anon, authenticated;
REVOKE ALL ON public.carton_rows FROM anon, authenticated;
REVOKE ALL ON public.notifications FROM anon, authenticated;
REVOKE ALL ON public.units FROM anon, authenticated;
REVOKE ALL ON public.user_buyers FROM anon, authenticated;
REVOKE ALL ON public.users FROM anon, authenticated;
REVOKE ALL ON public.users_directory FROM anon, authenticated;

GRANT ALL ON public.activity_log TO service_role;
GRANT ALL ON public.buyers TO service_role;
GRANT ALL ON public.carton_entries TO service_role;
GRANT ALL ON public.carton_rows TO service_role;
GRANT ALL ON public.notifications TO service_role;
GRANT ALL ON public.units TO service_role;
GRANT ALL ON public.user_buyers TO service_role;
GRANT ALL ON public.users TO service_role;
GRANT SELECT ON public.users_directory TO service_role;

-- 4. Storage: the profile-pictures bucket (private, unused by the app) had
--    policies letting anyone list, upload, overwrite or delete any file.
DROP POLICY IF EXISTS "profile_pictures_public_read" ON storage.objects;
DROP POLICY IF EXISTS "profile_pictures_insert" ON storage.objects;
DROP POLICY IF EXISTS "profile_pictures_update" ON storage.objects;
DROP POLICY IF EXISTS "profile_pictures_delete" ON storage.objects;