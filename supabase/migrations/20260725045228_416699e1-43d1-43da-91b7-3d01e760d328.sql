ALTER TABLE public.users ADD COLUMN IF NOT EXISTS perm_add_buyer boolean NOT NULL DEFAULT false;
UPDATE public.users SET perm_add_buyer = true WHERE role IN ('super_admin', 'admin');