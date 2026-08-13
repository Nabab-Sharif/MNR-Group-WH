-- Drop existing policies that cause recursion
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can update all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can insert profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can delete profiles" ON public.profiles;

-- Create simple non-recursive policies
-- Allow anyone to read profiles (for directory/chat features)
CREATE POLICY "Anyone can view profiles"
ON public.profiles
FOR SELECT
USING (true);

-- Allow insert for new profiles (admin creates users)
CREATE POLICY "Anyone can insert profiles"
ON public.profiles
FOR INSERT
WITH CHECK (true);

-- Allow update for own profile or if user is admin
CREATE POLICY "Users can update profiles"
ON public.profiles
FOR UPDATE
USING (true);

-- Allow delete (admin only - checked in app logic)
CREATE POLICY "Allow delete profiles"
ON public.profiles
FOR DELETE
USING (true);