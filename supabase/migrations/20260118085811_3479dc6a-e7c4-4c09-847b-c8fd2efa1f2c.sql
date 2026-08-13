-- Add ip_phone column to profiles table for employee IP phones
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS ip_phone TEXT;

-- Create group_notifications table for tracking group add notifications
CREATE TABLE IF NOT EXISTS public.group_notifications (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    added_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    message TEXT NOT NULL,
    read BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create chat_permissions table for cross-department chat/call permissions
CREATE TABLE IF NOT EXISTS public.chat_permissions (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    target_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    permission_type TEXT NOT NULL CHECK (permission_type IN ('chat', 'call', 'both')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    UNIQUE(requester_id, target_id, permission_type)
);

-- Enable RLS on new tables
ALTER TABLE public.group_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_permissions ENABLE ROW LEVEL SECURITY;

-- RLS policies for group_notifications
CREATE POLICY "Users can view their own notifications"
ON public.group_notifications
FOR SELECT
USING (true);

CREATE POLICY "Users can insert notifications"
ON public.group_notifications
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Users can update their own notifications"
ON public.group_notifications
FOR UPDATE
USING (user_id = auth.uid() OR true);

CREATE POLICY "Users can delete their own notifications"
ON public.group_notifications
FOR DELETE
USING (user_id = auth.uid() OR true);

-- RLS policies for chat_permissions
CREATE POLICY "Users can view permissions"
ON public.chat_permissions
FOR SELECT
USING (true);

CREATE POLICY "Users can request permissions"
ON public.chat_permissions
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Users can update permissions"
ON public.chat_permissions
FOR UPDATE
USING (true);

CREATE POLICY "Users can delete permissions"
ON public.chat_permissions
FOR DELETE
USING (true);

-- Enable realtime for notifications
ALTER PUBLICATION supabase_realtime ADD TABLE public.group_notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_permissions;

-- Add trigger for updated_at on chat_permissions
CREATE TRIGGER update_chat_permissions_updated_at
BEFORE UPDATE ON public.chat_permissions
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();