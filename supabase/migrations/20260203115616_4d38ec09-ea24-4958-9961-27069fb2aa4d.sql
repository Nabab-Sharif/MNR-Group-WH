-- Drop existing restrictive policies for call_logs
DROP POLICY IF EXISTS "Call logs readable by participants" ON public.call_logs;
DROP POLICY IF EXISTS "Call logs insert own" ON public.call_logs;
DROP POLICY IF EXISTS "Call logs update by participants" ON public.call_logs;
DROP POLICY IF EXISTS "Call logs delete own" ON public.call_logs;

-- Create permissive policies for call_logs (allow all authenticated operations)
CREATE POLICY "Call logs readable"
ON public.call_logs
FOR SELECT
USING (true);

CREATE POLICY "Call logs insert"
ON public.call_logs
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Call logs update"
ON public.call_logs
FOR UPDATE
USING (true)
WITH CHECK (true);

CREATE POLICY "Call logs delete"
ON public.call_logs
FOR DELETE
USING (true);

-- Drop existing restrictive policies for call_signaling
DROP POLICY IF EXISTS "Signaling readable by participants" ON public.call_signaling;
DROP POLICY IF EXISTS "Signaling insert own" ON public.call_signaling;
DROP POLICY IF EXISTS "Signaling delete by participants" ON public.call_signaling;

-- Create permissive policies for call_signaling
CREATE POLICY "Signaling readable"
ON public.call_signaling
FOR SELECT
USING (true);

CREATE POLICY "Signaling insert"
ON public.call_signaling
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Signaling delete"
ON public.call_signaling
FOR DELETE
USING (true);