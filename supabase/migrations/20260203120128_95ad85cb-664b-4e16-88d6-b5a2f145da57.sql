-- Drop existing restrictive policies for messages
DROP POLICY IF EXISTS "Messages read participants" ON public.messages;
DROP POLICY IF EXISTS "Messages insert own" ON public.messages;
DROP POLICY IF EXISTS "Messages update own" ON public.messages;
DROP POLICY IF EXISTS "Messages delete own" ON public.messages;

-- Create permissive policies for messages
CREATE POLICY "Messages readable"
ON public.messages
FOR SELECT
USING (true);

CREATE POLICY "Messages insert"
ON public.messages
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Messages update"
ON public.messages
FOR UPDATE
USING (true)
WITH CHECK (true);

CREATE POLICY "Messages delete"
ON public.messages
FOR DELETE
USING (true);

-- Drop existing restrictive policies for groups
DROP POLICY IF EXISTS "Groups readable if accessible" ON public.groups;
DROP POLICY IF EXISTS "Groups create own" ON public.groups;
DROP POLICY IF EXISTS "Groups update own" ON public.groups;
DROP POLICY IF EXISTS "Groups delete own" ON public.groups;

-- Create permissive policies for groups
CREATE POLICY "Groups readable"
ON public.groups
FOR SELECT
USING (true);

CREATE POLICY "Groups insert"
ON public.groups
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Groups update"
ON public.groups
FOR UPDATE
USING (true)
WITH CHECK (true);

CREATE POLICY "Groups delete"
ON public.groups
FOR DELETE
USING (true);

-- Drop existing restrictive policies for group_messages
DROP POLICY IF EXISTS "Group messages readable if group accessible" ON public.group_messages;
DROP POLICY IF EXISTS "Group messages insert if group accessible" ON public.group_messages;
DROP POLICY IF EXISTS "Group messages update own" ON public.group_messages;
DROP POLICY IF EXISTS "Group messages delete own" ON public.group_messages;

-- Create permissive policies for group_messages
CREATE POLICY "Group messages readable"
ON public.group_messages
FOR SELECT
USING (true);

CREATE POLICY "Group messages insert"
ON public.group_messages
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Group messages update"
ON public.group_messages
FOR UPDATE
USING (true)
WITH CHECK (true);

CREATE POLICY "Group messages delete"
ON public.group_messages
FOR DELETE
USING (true);

-- Drop existing restrictive policies for group_members
DROP POLICY IF EXISTS "Group members readable if in group" ON public.group_members;
DROP POLICY IF EXISTS "Group members insert by creator or dept head" ON public.group_members;
DROP POLICY IF EXISTS "Group members delete by creator or dept head" ON public.group_members;

-- Create permissive policies for group_members
CREATE POLICY "Group members readable"
ON public.group_members
FOR SELECT
USING (true);

CREATE POLICY "Group members insert"
ON public.group_members
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Group members delete"
ON public.group_members
FOR DELETE
USING (true);

-- Drop existing restrictive policies for group_notifications
DROP POLICY IF EXISTS "Group notifications read own" ON public.group_notifications;
DROP POLICY IF EXISTS "Group notifications insert by adder" ON public.group_notifications;
DROP POLICY IF EXISTS "Group notifications update own" ON public.group_notifications;
DROP POLICY IF EXISTS "Group notifications delete own" ON public.group_notifications;

-- Create permissive policies for group_notifications
CREATE POLICY "Group notifications readable"
ON public.group_notifications
FOR SELECT
USING (true);

CREATE POLICY "Group notifications insert"
ON public.group_notifications
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Group notifications update"
ON public.group_notifications
FOR UPDATE
USING (true)
WITH CHECK (true);

CREATE POLICY "Group notifications delete"
ON public.group_notifications
FOR DELETE
USING (true);