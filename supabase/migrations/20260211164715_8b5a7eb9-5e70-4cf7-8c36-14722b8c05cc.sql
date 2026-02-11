
-- Add NSR (Numero Sequencial de Registro) for Portaria 671 compliance
ALTER TABLE public.punches ADD COLUMN IF NOT EXISTS nsr SERIAL;

-- Create index for NSR lookups
CREATE INDEX IF NOT EXISTS idx_punches_nsr ON public.punches (nsr);
