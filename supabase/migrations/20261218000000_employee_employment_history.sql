-- Snapshots record what was known, without inventing missing historic dates.
CREATE TABLE public.employee_employment_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  empresa_id uuid NOT NULL,
  matricula text NOT NULL,
  data_admissao date,
  data_demissao date,
  motivo_demissao text,
  ativo boolean NOT NULL,
  source text NOT NULL CHECK (source IN ('baseline', 'change')),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_by uuid,
  FOREIGN KEY (organization_id, employee_id) REFERENCES public.employees (organization_id, id)
);
CREATE INDEX employee_employment_history_employee_idx ON public.employee_employment_history (organization_id, employee_id, recorded_at, id);
ALTER TABLE public.employee_employment_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_employment_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.employee_employment_history TO authenticated;
GRANT SELECT ON public.employee_employment_history TO service_role;
CREATE POLICY employee_employment_history_select ON public.employee_employment_history
  FOR SELECT TO authenticated USING (public.can_manage_organization(organization_id));

CREATE FUNCTION public.record_employee_employment_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'Não é possível transferir o funcionário entre organizações.' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' OR (NEW.empresa_id, NEW.matricula, NEW.data_admissao, NEW.data_demissao, NEW.motivo_demissao, NEW.ativo)
    IS DISTINCT FROM (OLD.empresa_id, OLD.matricula, OLD.data_admissao, OLD.data_demissao, OLD.motivo_demissao, OLD.ativo) THEN
    IF NEW.ativo AND NEW.data_demissao IS NOT NULL THEN
      RAISE EXCEPTION 'Funcionário ativo não pode ter data de desligamento.' USING ERRCODE = '23514';
    END IF;
    IF NEW.data_admissao IS NOT NULL AND NEW.data_demissao < NEW.data_admissao THEN
      RAISE EXCEPTION 'A data de desligamento não pode anteceder a admissão.' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.employee_employment_history
      (organization_id, employee_id, empresa_id, matricula, data_admissao, data_demissao, motivo_demissao, ativo, source, recorded_by)
    VALUES (NEW.organization_id, NEW.id, NEW.empresa_id, NEW.matricula, NEW.data_admissao, NEW.data_demissao, NEW.motivo_demissao, NEW.ativo, 'change', auth.uid());
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.record_employee_employment_history() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER employee_employment_history_record AFTER INSERT OR UPDATE ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.record_employee_employment_history();

-- Migration takes a single snapshot of existing data. Earlier changes cannot be reconstructed.
INSERT INTO public.employee_employment_history
  (organization_id, employee_id, empresa_id, matricula, data_admissao, data_demissao, motivo_demissao, ativo, source)
SELECT organization_id, id, empresa_id, matricula, data_admissao, data_demissao, motivo_demissao, ativo, 'baseline'
FROM public.employees;

