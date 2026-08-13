-- Add meeting_time column to groups table
ALTER TABLE public.groups ADD COLUMN meeting_time timestamp with time zone;

-- Create meetings table for storing meeting details and join links
CREATE TABLE public.meetings (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  meeting_time timestamp with time zone NOT NULL,
  join_code text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(6), 'hex'),
  created_by uuid REFERENCES public.profiles(id),
  is_active boolean DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS on meetings
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;

-- Meetings policies
CREATE POLICY "Meetings readable by group members"
ON public.meetings FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_members.group_id = meetings.group_id
    AND group_members.user_id = auth.uid()
  )
);

CREATE POLICY "Meetings insert by group creator"
ON public.meetings FOR INSERT
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.groups
    WHERE groups.id = group_id
    AND groups.created_by = auth.uid()
  )
);

CREATE POLICY "Meetings update by creator"
ON public.meetings FOR UPDATE
USING (created_by = auth.uid())
WITH CHECK (created_by = auth.uid());

CREATE POLICY "Meetings delete by creator"
ON public.meetings FOR DELETE
USING (created_by = auth.uid());

-- Create meeting_reminders table for tracking sent reminders
CREATE TABLE public.meeting_reminders (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  reminder_type text NOT NULL, -- 'created', '30min', '10min'
  sent_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS on meeting_reminders
ALTER TABLE public.meeting_reminders ENABLE ROW LEVEL SECURITY;

-- Allow reading/inserting reminders
CREATE POLICY "Reminders readable" ON public.meeting_reminders FOR SELECT USING (true);
CREATE POLICY "Reminders insertable" ON public.meeting_reminders FOR INSERT WITH CHECK (true);

-- Enable realtime for meetings
ALTER PUBLICATION supabase_realtime ADD TABLE public.meetings;