-- Administrative intent is separate from the employee's personal consent.
ALTER TABLE public.employees ADD COLUMN biometric_requested boolean NOT NULL DEFAULT false;
UPDATE public.employees SET biometric_requested = true WHERE facial_enabled;

CREATE FUNCTION public.guard_biometric_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.biometric_requested AND NOT NEW.biometric_requested THEN
    NEW.facial_enabled := false;
  END IF;
  IF NEW.facial_enabled AND NOT NEW.biometric_requested THEN
    RAISE EXCEPTION 'Biometria não solicitada pela empresa' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_biometric_request() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER aa_guard_biometric_request BEFORE INSERT OR UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.guard_biometric_request();
