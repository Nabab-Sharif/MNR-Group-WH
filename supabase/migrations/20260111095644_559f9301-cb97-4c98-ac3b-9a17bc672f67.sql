-- Relax chat/group policies to work with current (non-auth) login model
-- Messages
DROP POLICY IF EXISTS "Users can view their own messages" ON public.messages;
DROP POLICY IF EXISTS "Users can send messages" ON public.messages;
DROP POLICY IF EXISTS "Users can update their own messages" ON public.messages;
DROP POLICY IF EXISTS "Users can delete their own messages" ON public.messages;

CREATE POLICY "Messages are accessible" ON public.messages
FOR ALL
USING (true)
WITH CHECK (true);

-- Group messages
DROP POLICY IF EXISTS "Users can send group messages" ON public.group_messages;
DROP POLICY IF EXISTS "Users can update their own group messages" ON public.group_messages;

CREATE POLICY "Group messages are editable" ON public.group_messages
FOR ALL
USING (true)
WITH CHECK (true);

-- Groups
DROP POLICY IF EXISTS "Users can create groups" ON public.groups;

CREATE POLICY "Groups are manageable" ON public.groups
FOR ALL
USING (true)
WITH CHECK (true);
