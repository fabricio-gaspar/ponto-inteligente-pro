-- Employee acknowledgements are evidence and must not live as mutable flags on
-- the administrative document row.

CREATE TABLE IF NOT EXISTS public.document_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id),
  document_id uuid NOT NULL REFERENCES public.employee_documents(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  ip text,
  user_agent text,
  UNIQUE (organization_id, document_id, employee_id)
);

INSERT INTO public.document_receipts (
  organization_id, document_id, employee_id, acknowledged_at, ip
)
SELECT
  organization_id,
  id,
  employee_id,
  COALESCE(recebimento_data, created_at),
  recebimento_ip
FROM public.employee_documents
WHERE recebimento_confirmado
ON CONFLICT (organization_id, document_id, employee_id) DO NOTHING;

ALTER TABLE public.document_receipts ENABLE ROW LEVEL SECURITY;

CREATE POLICY document_receipts_tenant_select
  ON public.document_receipts FOR SELECT TO authenticated
  USING (public.is_organization_member(organization_id));

DROP TRIGGER IF EXISTS trg_immutable_document_receipts ON public.document_receipts;
CREATE TRIGGER trg_immutable_document_receipts
  BEFORE UPDATE OR DELETE ON public.document_receipts
  FOR EACH ROW EXECUTE FUNCTION public.prevent_evidence_mutation();

CREATE INDEX IF NOT EXISTS idx_document_receipts_employee
  ON public.document_receipts (organization_id, employee_id, acknowledged_at);
