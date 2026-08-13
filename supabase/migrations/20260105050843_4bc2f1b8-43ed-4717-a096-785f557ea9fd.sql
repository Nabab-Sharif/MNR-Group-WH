-- Add login_id column to departments for department login
ALTER TABLE public.departments ADD COLUMN login_id TEXT UNIQUE;

-- Create index for faster lookup
CREATE INDEX idx_departments_login_id ON public.departments(login_id) WHERE login_id IS NOT NULL;