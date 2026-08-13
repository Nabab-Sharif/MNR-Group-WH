-- Add unit_id column to departments table to link departments to units
ALTER TABLE public.departments 
ADD COLUMN unit_id uuid REFERENCES public.units(id) ON DELETE SET NULL;

-- Remove department_id from units table (wrong direction)
ALTER TABLE public.units 
DROP COLUMN IF EXISTS department_id;