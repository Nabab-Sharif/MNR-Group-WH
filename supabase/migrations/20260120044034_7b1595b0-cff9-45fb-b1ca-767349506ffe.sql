-- Tighten access control for groups + group chat, and prevent profile privilege escalation

-- PROFILES: restrict writes to self; keep read for authenticated users
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_policy ON public.profiles;
DROP POLICY IF EXISTS profiles_insert_policy ON public.profiles;
DROP POLICY IF EXISTS profiles_update_policy ON public.profiles;
DROP POLICY IF EXISTS profiles_delete_policy ON public.profiles;

CREATE POLICY "Profiles readable (authenticated)"
ON public.profiles
FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "Profiles insert self"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (id = auth.uid());

CREATE POLICY "Profiles update self"
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = auth.uid())
WITH CHECK (id = auth.uid());

CREATE POLICY "Profiles delete self"
ON public.profiles
FOR DELETE
TO authenticated
USING (id = auth.uid());

-- Prevent users from elevating privileges by editing is_admin/is_head/verified
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow system/service operations (no auth context) to proceed
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- Only allow user to update their own row (belt & suspenders)
  IF NEW.id <> auth.uid() THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;

  IF NEW.is_admin IS DISTINCT FROM OLD.is_admin
     OR NEW.is_head IS DISTINCT FROM OLD.is_head
     OR NEW.verified IS DISTINCT FROM OLD.verified THEN
    RAISE EXCEPTION 'Not allowed to change role/verification fields';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_privilege_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_privilege_escalation
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_profile_privilege_escalation();


-- GROUPS: only visible if same department OR explicitly added; unit groups only via explicit add
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Groups are viewable by everyone" ON public.groups;
DROP POLICY IF EXISTS "Groups are manageable" ON public.groups;

CREATE POLICY "Groups readable if accessible"
ON public.groups
FOR SELECT
TO authenticated
USING (
  (
    type = 'department'
    AND target_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.department_id = groups.target_id
    )
  )
  OR (
    EXISTS (
      SELECT 1
      FROM public.group_members gm
      WHERE gm.group_id = groups.id
        AND gm.user_id = auth.uid()
    )
  )
);

CREATE POLICY "Groups create own"
ON public.groups
FOR INSERT
TO authenticated
WITH CHECK (created_by = auth.uid());

CREATE POLICY "Groups update own"
ON public.groups
FOR UPDATE
TO authenticated
USING (created_by = auth.uid())
WITH CHECK (created_by = auth.uid());

CREATE POLICY "Groups delete own"
ON public.groups
FOR DELETE
TO authenticated
USING (created_by = auth.uid());


-- GROUP MEMBERS: readable only to members; manageable by department head (same dept group) or group creator
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Group members are viewable by everyone" ON public.group_members;
DROP POLICY IF EXISTS "Group members are manageable" ON public.group_members;

CREATE POLICY "Group members readable if in group"
ON public.group_members
FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1
    FROM public.group_members gm2
    WHERE gm2.group_id = group_members.group_id
      AND gm2.user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.groups g
    JOIN public.profiles p ON p.id = auth.uid()
    WHERE g.id = group_members.group_id
      AND g.type = 'department'
      AND g.target_id = p.department_id
  )
);

CREATE POLICY "Group members insert by creator or dept head"
ON public.group_members
FOR INSERT
TO authenticated
WITH CHECK (
  added_by = auth.uid()
  AND (
    EXISTS (
      SELECT 1
      FROM public.groups g
      WHERE g.id = group_members.group_id
        AND g.created_by = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.groups g
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE g.id = group_members.group_id
        AND g.type = 'department'
        AND g.target_id = p.department_id
        AND COALESCE(p.is_head,false) = true
    )
  )
);

CREATE POLICY "Group members delete by creator or dept head"
ON public.group_members
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.groups g
    WHERE g.id = group_members.group_id
      AND g.created_by = auth.uid()
  )
  OR (
    EXISTS (
      SELECT 1
      FROM public.groups g
      JOIN public.profiles p ON p.id = auth.uid()
      WHERE g.id = group_members.group_id
        AND g.type = 'department'
        AND g.target_id = p.department_id
        AND COALESCE(p.is_head,false) = true
    )
  )
);


-- GROUP MESSAGES: readable/writable only if user has access to the group; edit/delete only own messages
ALTER TABLE public.group_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Group messages are viewable by everyone" ON public.group_messages;
DROP POLICY IF EXISTS "Group messages are editable" ON public.group_messages;

CREATE POLICY "Group messages readable if group accessible"
ON public.group_messages
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.groups g
    WHERE g.id = group_messages.group_id
      AND (
        (
          g.type = 'department'
          AND g.target_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.department_id = g.target_id
          )
        )
        OR EXISTS (
          SELECT 1
          FROM public.group_members gm
          WHERE gm.group_id = g.id
            AND gm.user_id = auth.uid()
        )
      )
  )
);

CREATE POLICY "Group messages insert if group accessible"
ON public.group_messages
FOR INSERT
TO authenticated
WITH CHECK (
  sender_id = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.groups g
    WHERE g.id = group_messages.group_id
      AND (
        (
          g.type = 'department'
          AND g.target_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = auth.uid()
              AND p.department_id = g.target_id
          )
        )
        OR EXISTS (
          SELECT 1
          FROM public.group_members gm
          WHERE gm.group_id = g.id
            AND gm.user_id = auth.uid()
        )
      )
  )
);

CREATE POLICY "Group messages update own"
ON public.group_messages
FOR UPDATE
TO authenticated
USING (sender_id = auth.uid())
WITH CHECK (sender_id = auth.uid());

CREATE POLICY "Group messages delete own"
ON public.group_messages
FOR DELETE
TO authenticated
USING (sender_id = auth.uid());


-- GROUP NOTIFICATIONS: remove permissive OR true (security fix)
ALTER TABLE public.group_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own notifications" ON public.group_notifications;
DROP POLICY IF EXISTS "Users can insert notifications" ON public.group_notifications;
DROP POLICY IF EXISTS "Users can update their own notifications" ON public.group_notifications;
DROP POLICY IF EXISTS "Users can delete their own notifications" ON public.group_notifications;

CREATE POLICY "Group notifications read own"
ON public.group_notifications
FOR SELECT
TO authenticated
USING (user_id = auth.uid());

CREATE POLICY "Group notifications insert by adder"
ON public.group_notifications
FOR INSERT
TO authenticated
WITH CHECK (added_by = auth.uid());

CREATE POLICY "Group notifications update own"
ON public.group_notifications
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

CREATE POLICY "Group notifications delete own"
ON public.group_notifications
FOR DELETE
TO authenticated
USING (user_id = auth.uid());
