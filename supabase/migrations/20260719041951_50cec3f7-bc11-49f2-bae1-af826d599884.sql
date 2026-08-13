-- user_buyers mapping (which store users can access which buyers)
CREATE TABLE IF NOT EXISTS public.user_buyers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES public.buyers(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, buyer_id)
);

GRANT SELECT ON public.user_buyers TO anon, authenticated;
GRANT ALL ON public.user_buyers TO service_role;

ALTER TABLE public.user_buyers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_buyers read" ON public.user_buyers;
CREATE POLICY "user_buyers read" ON public.user_buyers FOR SELECT USING (true);

CREATE INDEX IF NOT EXISTS user_buyers_user_id_idx ON public.user_buyers (user_id);
CREATE INDEX IF NOT EXISTS user_buyers_buyer_id_idx ON public.user_buyers (buyer_id);

-- Enable realtime on warehouse tables
ALTER TABLE public.units REPLICA IDENTITY FULL;
ALTER TABLE public.buyers REPLICA IDENTITY FULL;
ALTER TABLE public.users REPLICA IDENTITY FULL;
ALTER TABLE public.carton_entries REPLICA IDENTITY FULL;
ALTER TABLE public.carton_rows REPLICA IDENTITY FULL;
ALTER TABLE public.user_buyers REPLICA IDENTITY FULL;

DO $$
BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.units; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.buyers; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.users; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.carton_entries; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.carton_rows; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.user_buyers; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;