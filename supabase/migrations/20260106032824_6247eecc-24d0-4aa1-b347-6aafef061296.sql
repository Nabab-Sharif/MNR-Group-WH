-- Fix call_logs RLS policies to allow inserts
DROP POLICY IF EXISTS "Users can create call logs" ON public.call_logs;
DROP POLICY IF EXISTS "Users can view their call logs" ON public.call_logs;

-- Simple policies without auth.uid() dependency
CREATE POLICY "call_logs_select_policy"
ON public.call_logs
FOR SELECT
USING (true);

CREATE POLICY "call_logs_insert_policy"
ON public.call_logs
FOR INSERT
WITH CHECK (true);

CREATE POLICY "call_logs_update_policy"
ON public.call_logs
FOR UPDATE
USING (true);

CREATE POLICY "call_logs_delete_policy"
ON public.call_logs
FOR DELETE
USING (true);