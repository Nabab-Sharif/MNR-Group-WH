-- Add is_head column to profiles for department heads
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_head BOOLEAN DEFAULT false;

-- Create group_members table for managing custom group membership
CREATE TABLE IF NOT EXISTS public.group_members (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(group_id, user_id)
);

-- Enable RLS on group_members
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;

-- RLS policies for group_members
CREATE POLICY "Group members are viewable by everyone" ON public.group_members
FOR SELECT USING (true);

CREATE POLICY "Group members are manageable" ON public.group_members
FOR ALL USING (true) WITH CHECK (true);

-- Add realtime for group_members
ALTER PUBLICATION supabase_realtime ADD TABLE public.group_members;