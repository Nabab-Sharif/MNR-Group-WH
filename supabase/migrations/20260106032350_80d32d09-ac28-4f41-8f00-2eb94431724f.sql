-- Drop ALL existing policies on profiles table
DROP POLICY IF EXISTS "Admins can manage all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Profiles are viewable by verified users" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Anyone can view profiles" ON public.profiles;
DROP POLICY IF EXISTS "Anyone can insert profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can update profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow delete profiles" ON public.profiles;

-- Create simple policies without any recursion
CREATE POLICY "profiles_select_policy"
ON public.profiles
FOR SELECT
USING (true);

CREATE POLICY "profiles_insert_policy"
ON public.profiles
FOR INSERT
WITH CHECK (true);

CREATE POLICY "profiles_update_policy"
ON public.profiles
FOR UPDATE
USING (true);

CREATE POLICY "profiles_delete_policy"
ON public.profiles
FOR DELETE
USING (true);

-- Also fix departments policies that have recursion
DROP POLICY IF EXISTS "Only admins can manage departments" ON public.departments;

CREATE POLICY "departments_all_policy"
ON public.departments
FOR ALL
USING (true);

-- Fix units policies
DROP POLICY IF EXISTS "Only admins can manage units" ON public.units;

CREATE POLICY "units_all_policy"
ON public.units
FOR ALL
USING (true);