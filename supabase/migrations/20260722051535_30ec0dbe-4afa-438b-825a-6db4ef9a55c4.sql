ALTER TABLE public.users ADD COLUMN IF NOT EXISTS perm_issue boolean NOT NULL DEFAULT false;
UPDATE public.users SET perm_issue = true WHERE role IN ('super_admin','admin');