ALTER TABLE public.carton_rows
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.update_carton_rows_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS carton_rows_updated_at ON public.carton_rows;
CREATE TRIGGER carton_rows_updated_at
BEFORE UPDATE ON public.carton_rows
FOR EACH ROW
EXECUTE FUNCTION public.update_carton_rows_updated_at();