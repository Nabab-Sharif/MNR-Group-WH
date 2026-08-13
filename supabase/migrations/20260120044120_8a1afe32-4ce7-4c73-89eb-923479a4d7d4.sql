-- Fix remaining permissive USING (true) policies on other tables

-- CALL LOGS: participants can view, insert, update their own calls
ALTER TABLE public.call_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS call_logs_select_policy ON public.call_logs;
DROP POLICY IF EXISTS call_logs_insert_policy ON public.call_logs;
DROP POLICY IF EXISTS call_logs_update_policy ON public.call_logs;
DROP POLICY IF EXISTS call_logs_delete_policy ON public.call_logs;

CREATE POLICY "Call logs readable by participants"
ON public.call_logs
FOR SELECT
TO authenticated
USING (caller_id = auth.uid() OR receiver_id = auth.uid());

CREATE POLICY "Call logs insert own"
ON public.call_logs
FOR INSERT
TO authenticated
WITH CHECK (caller_id = auth.uid());

CREATE POLICY "Call logs update by participants"
ON public.call_logs
FOR UPDATE
TO authenticated
USING (caller_id = auth.uid() OR receiver_id = auth.uid())
WITH CHECK (caller_id = auth.uid() OR receiver_id = auth.uid());

CREATE POLICY "Call logs delete own"
ON public.call_logs
FOR DELETE
TO authenticated
USING (caller_id = auth.uid());


-- CALL SIGNALING: participants can view/insert/delete their signals
ALTER TABLE public.call_signaling ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view signaling" ON public.call_signaling;
DROP POLICY IF EXISTS "Anyone can insert signaling" ON public.call_signaling;
DROP POLICY IF EXISTS "Anyone can delete signaling" ON public.call_signaling;

CREATE POLICY "Signaling readable by participants"
ON public.call_signaling
FOR SELECT
TO authenticated
USING (caller_id = auth.uid() OR receiver_id = auth.uid());

CREATE POLICY "Signaling insert own"
ON public.call_signaling
FOR INSERT
TO authenticated
WITH CHECK (caller_id = auth.uid());

CREATE POLICY "Signaling delete by participants"
ON public.call_signaling
FOR DELETE
TO authenticated
USING (caller_id = auth.uid() OR receiver_id = auth.uid());


-- CHAT PERMISSIONS: only involved users can view/manage
ALTER TABLE public.chat_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view permissions" ON public.chat_permissions;
DROP POLICY IF EXISTS "Users can request permissions" ON public.chat_permissions;
DROP POLICY IF EXISTS "Users can update permissions" ON public.chat_permissions;
DROP POLICY IF EXISTS "Users can delete permissions" ON public.chat_permissions;

CREATE POLICY "Chat permissions read involved"
ON public.chat_permissions
FOR SELECT
TO authenticated
USING (requester_id = auth.uid() OR target_id = auth.uid() OR approved_by = auth.uid());

CREATE POLICY "Chat permissions insert own request"
ON public.chat_permissions
FOR INSERT
TO authenticated
WITH CHECK (requester_id = auth.uid());

CREATE POLICY "Chat permissions update involved"
ON public.chat_permissions
FOR UPDATE
TO authenticated
USING (requester_id = auth.uid() OR target_id = auth.uid() OR approved_by = auth.uid())
WITH CHECK (requester_id = auth.uid() OR target_id = auth.uid() OR approved_by = auth.uid());

CREATE POLICY "Chat permissions delete requester"
ON public.chat_permissions
FOR DELETE
TO authenticated
USING (requester_id = auth.uid());


-- DEPARTMENTS: already publicly readable, restrict write to admins via trigger
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Departments are viewable by everyone" ON public.departments;
DROP POLICY IF EXISTS departments_all_policy ON public.departments;

CREATE POLICY "Departments readable"
ON public.departments
FOR SELECT
TO authenticated
USING (true);

-- Only admins can insert/update/delete departments (check via function)
CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT is_admin FROM public.profiles WHERE id = _user_id), false);
$$;

CREATE POLICY "Departments insert admin"
ON public.departments
FOR INSERT
TO authenticated
WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Departments update admin"
ON public.departments
FOR UPDATE
TO authenticated
USING (public.is_admin(auth.uid()))
WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Departments delete admin"
ON public.departments
FOR DELETE
TO authenticated
USING (public.is_admin(auth.uid()));


-- UNITS: same pattern as departments
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Units are viewable by everyone" ON public.units;
DROP POLICY IF EXISTS units_all_policy ON public.units;

CREATE POLICY "Units readable"
ON public.units
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "Units insert admin"
ON public.units
FOR INSERT
TO authenticated
WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Units update admin"
ON public.units
FOR UPDATE
TO authenticated
USING (public.is_admin(auth.uid()))
WITH CHECK (public.is_admin(auth.uid()));

CREATE POLICY "Units delete admin"
ON public.units
FOR DELETE
TO authenticated
USING (public.is_admin(auth.uid()));


-- PUSH SUBSCRIPTIONS: only own subscriptions
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can insert their own subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can update their own subscriptions" ON public.push_subscriptions;
DROP POLICY IF EXISTS "Users can delete their own subscriptions" ON public.push_subscriptions;

CREATE POLICY "Push subscriptions read own"
ON public.push_subscriptions
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

CREATE POLICY "Push subscriptions insert own"
ON public.push_subscriptions
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Push subscriptions update own"
ON public.push_subscriptions
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Push subscriptions delete own"
ON public.push_subscriptions
FOR DELETE
TO authenticated
USING (user_id = auth.uid());


-- MESSAGES: participants only
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Messages are accessible" ON public.messages;

CREATE POLICY "Messages read participants"
ON public.messages
FOR SELECT
TO authenticated
USING (sender_id = auth.uid() OR receiver_id = auth.uid());

CREATE POLICY "Messages insert own"
ON public.messages
FOR INSERT
TO authenticated
WITH CHECK (sender_id = auth.uid());

CREATE POLICY "Messages update own"
ON public.messages
FOR UPDATE
TO authenticated
USING (sender_id = auth.uid() OR receiver_id = auth.uid())
WITH CHECK (sender_id = auth.uid() OR receiver_id = auth.uid());

CREATE POLICY "Messages delete own"
ON public.messages
FOR DELETE
TO authenticated
USING (sender_id = auth.uid());
