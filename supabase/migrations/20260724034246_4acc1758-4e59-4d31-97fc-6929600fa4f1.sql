
ALTER TABLE public.carton_entries DROP CONSTRAINT IF EXISTS carton_entries_created_by_fkey;
ALTER TABLE public.carton_entries ADD CONSTRAINT carton_entries_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_unit_id_fkey;
ALTER TABLE public.users ADD CONSTRAINT users_unit_id_fkey FOREIGN KEY (unit_id) REFERENCES public.units(id) ON DELETE SET NULL;

ALTER TABLE public.activity_log DROP CONSTRAINT IF EXISTS activity_log_user_id_fkey;
ALTER TABLE public.activity_log ADD CONSTRAINT activity_log_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_entry_id_fkey;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_entry_id_fkey FOREIGN KEY (entry_id) REFERENCES public.carton_entries(id) ON DELETE SET NULL;
