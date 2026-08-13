
CREATE POLICY "notifications update" ON public.notifications FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "notifications delete" ON public.notifications FOR DELETE USING (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO anon, authenticated;
GRANT ALL ON public.notifications TO service_role;
