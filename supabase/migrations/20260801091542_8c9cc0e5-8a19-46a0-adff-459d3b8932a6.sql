ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_login_browser text,
  ADD COLUMN IF NOT EXISTS last_login_device text,
  ADD COLUMN IF NOT EXISTS last_login_os text;