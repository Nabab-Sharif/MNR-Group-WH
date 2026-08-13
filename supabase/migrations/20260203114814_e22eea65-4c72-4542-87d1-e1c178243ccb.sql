-- Drop existing restrictive SELECT policy for units
DROP POLICY IF EXISTS "Units readable" ON public.units;

-- Create permissive SELECT policy (anyone can read units - it's organizational data)
CREATE POLICY "Units readable by all"
ON public.units
FOR SELECT
USING (true);

-- Drop existing restrictive SELECT policy for departments
DROP POLICY IF EXISTS "Departments readable" ON public.departments;

-- Create permissive SELECT policy for departments
CREATE POLICY "Departments readable by all"
ON public.departments
FOR SELECT
USING (true);

-- Drop existing restrictive SELECT policy for profiles
DROP POLICY IF EXISTS "Profiles readable (authenticated)" ON public.profiles;

-- Create permissive SELECT policy for profiles (organizational directory)
CREATE POLICY "Profiles readable by all"
ON public.profiles
FOR SELECT
USING (true);