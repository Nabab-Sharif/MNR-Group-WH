
-- Drop old edge function related tables and everything
DROP TABLE IF EXISTS public.push_subscriptions CASCADE;
DROP TABLE IF EXISTS public.meeting_reminders CASCADE;
DROP TABLE IF EXISTS public.meetings CASCADE;
DROP TABLE IF EXISTS public.call_signaling CASCADE;
DROP TABLE IF EXISTS public.call_logs CASCADE;
DROP TABLE IF EXISTS public.chat_permissions CASCADE;
DROP TABLE IF EXISTS public.group_notifications CASCADE;
DROP TABLE IF EXISTS public.group_messages CASCADE;
DROP TABLE IF EXISTS public.group_members CASCADE;
DROP TABLE IF EXISTS public.groups CASCADE;
DROP TABLE IF EXISTS public.messages CASCADE;
DROP TABLE IF EXISTS public.profiles CASCADE;
DROP TABLE IF EXISTS public.departments CASCADE;
DROP TABLE IF EXISTS public.units CASCADE;

DROP FUNCTION IF EXISTS public.is_admin(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.prevent_profile_privilege_escalation() CASCADE;

-- =========================================================
-- New warehouse schema
-- =========================================================

-- Reusable updated_at trigger fn already exists (update_updated_at_column)

-- UNITS / OFFICES
CREATE TABLE public.units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  location text,
  status boolean NOT NULL DEFAULT true,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.units TO anon, authenticated;
GRANT ALL ON public.units TO service_role;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
CREATE POLICY "units read" ON public.units FOR SELECT USING (true);

-- USERS (app users, not auth.users)
CREATE TABLE public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  access_id text NOT NULL UNIQUE,
  name text NOT NULL,
  role text NOT NULL DEFAULT 'store_user' CHECK (role IN ('super_admin','store_user')),
  unit_id uuid REFERENCES public.units(id) ON DELETE SET NULL,
  phone text,
  destination text,
  is_active boolean NOT NULL DEFAULT true,
  is_deleted boolean NOT NULL DEFAULT false,
  perm_add boolean NOT NULL DEFAULT false,
  perm_edit boolean NOT NULL DEFAULT false,
  perm_delete boolean NOT NULL DEFAULT false,
  perm_print boolean NOT NULL DEFAULT false,
  perm_excel boolean NOT NULL DEFAULT false,
  perm_delete_history boolean NOT NULL DEFAULT false,
  perm_clear_notifications boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.users TO anon, authenticated;
GRANT ALL ON public.users TO service_role;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "users read" ON public.users FOR SELECT USING (true);

-- BUYERS
CREATE TABLE public.buyers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  unit_id uuid NOT NULL REFERENCES public.units(id) ON DELETE CASCADE,
  is_deleted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.buyers TO anon, authenticated;
GRANT ALL ON public.buyers TO service_role;
ALTER TABLE public.buyers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "buyers read" ON public.buyers FOR SELECT USING (true);

-- CARTON ENTRIES
CREATE TABLE public.carton_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES public.buyers(id) ON DELETE CASCADE,
  si_no text,
  entry_date date NOT NULL DEFAULT CURRENT_DATE,
  challan text,
  po_no text,
  style text,
  entry_type text NOT NULL CHECK (entry_type IN ('recv','stock','ship','sample')),
  remarks text,
  is_deleted boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.carton_entries TO anon, authenticated;
GRANT ALL ON public.carton_entries TO service_role;
ALTER TABLE public.carton_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "carton_entries read" ON public.carton_entries FOR SELECT USING (true);
CREATE INDEX idx_carton_entries_buyer ON public.carton_entries(buyer_id);
CREATE INDEX idx_carton_entries_type ON public.carton_entries(entry_type);

-- CARTON ROWS
CREATE TABLE public.carton_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES public.carton_entries(id) ON DELETE CASCADE,
  cartons integer NOT NULL DEFAULT 0,
  pcs_per_ctn integer NOT NULL DEFAULT 0,
  location text,
  rack text,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.carton_rows TO anon, authenticated;
GRANT ALL ON public.carton_rows TO service_role;
ALTER TABLE public.carton_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "carton_rows read" ON public.carton_rows FOR SELECT USING (true);
CREATE INDEX idx_carton_rows_entry ON public.carton_rows(entry_id);

-- NOTIFICATIONS
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  entry_id uuid REFERENCES public.carton_entries(id) ON DELETE SET NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.notifications TO anon, authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "notifications read" ON public.notifications FOR SELECT USING (true);
CREATE INDEX idx_notifications_user ON public.notifications(user_id, is_read);

-- ACTIVITY LOG
CREATE TABLE public.activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.activity_log TO anon, authenticated;
GRANT ALL ON public.activity_log TO service_role;
ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "activity_log read" ON public.activity_log FOR SELECT USING (true);

-- Triggers for updated_at
CREATE TRIGGER units_updated_at BEFORE UPDATE ON public.units FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER buyers_updated_at BEFORE UPDATE ON public.buyers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER carton_entries_updated_at BEFORE UPDATE ON public.carton_entries FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
