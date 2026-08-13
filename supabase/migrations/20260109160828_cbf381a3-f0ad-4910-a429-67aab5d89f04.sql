-- Create call_signaling table for WebRTC signaling
CREATE TABLE public.call_signaling (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  call_id UUID NOT NULL,
  caller_id UUID NOT NULL,
  receiver_id UUID NOT NULL,
  call_type TEXT NOT NULL DEFAULT 'audio',
  signal_type TEXT NOT NULL,
  signal_data JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.call_signaling ENABLE ROW LEVEL SECURITY;

-- Policies for call signaling (public access for now since no auth.uid() in this app)
CREATE POLICY "Anyone can view signaling" 
ON public.call_signaling 
FOR SELECT 
USING (true);

CREATE POLICY "Anyone can insert signaling" 
ON public.call_signaling 
FOR INSERT 
WITH CHECK (true);

CREATE POLICY "Anyone can delete signaling" 
ON public.call_signaling 
FOR DELETE 
USING (true);

-- Enable realtime for call_signaling
ALTER PUBLICATION supabase_realtime ADD TABLE public.call_signaling;