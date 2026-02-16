
-- 1. Add columns to employees table
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS endereco text,
  ADD COLUMN IF NOT EXISTS bairro text,
  ADD COLUMN IF NOT EXISTS cidade text,
  ADD COLUMN IF NOT EXISTS estado text,
  ADD COLUMN IF NOT EXISTS cep text,
  ADD COLUMN IF NOT EXISTS telefone text,
  ADD COLUMN IF NOT EXISTS celular text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS data_nascimento date,
  ADD COLUMN IF NOT EXISTS sexo text,
  ADD COLUMN IF NOT EXISTS estado_civil text,
  ADD COLUMN IF NOT EXISTS escolaridade text,
  ADD COLUMN IF NOT EXISTS nacionalidade text,
  ADD COLUMN IF NOT EXISTS naturalidade text,
  ADD COLUMN IF NOT EXISTS nome_mae text,
  ADD COLUMN IF NOT EXISTS nome_pai text,
  ADD COLUMN IF NOT EXISTS rg text,
  ADD COLUMN IF NOT EXISTS rg_orgao text,
  ADD COLUMN IF NOT EXISTS titulo_eleitor text,
  ADD COLUMN IF NOT EXISTS reservista text,
  ADD COLUMN IF NOT EXISTS banco text,
  ADD COLUMN IF NOT EXISTS agencia text,
  ADD COLUMN IF NOT EXISTS conta text,
  ADD COLUMN IF NOT EXISTS pix text;

-- 2. Create employee_leaves table
CREATE TABLE public.employee_leaves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  data_inicio date NOT NULL,
  data_fim date,
  motivo text,
  cid text,
  documento_numero text,
  medico_nome text,
  crm text,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.employee_leaves ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth users can read employee_leaves" ON public.employee_leaves FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert employee_leaves" ON public.employee_leaves FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update employee_leaves" ON public.employee_leaves FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete employee_leaves" ON public.employee_leaves FOR DELETE USING (auth.uid() IS NOT NULL);

CREATE INDEX idx_employee_leaves_employee_id ON public.employee_leaves(employee_id);

-- 3. Create employee_documents table
CREATE TABLE public.employee_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  tipo text NOT NULL,
  titulo text NOT NULL,
  descricao text,
  referencia text,
  file_url text,
  file_name text,
  recebimento_confirmado boolean NOT NULL DEFAULT false,
  recebimento_data timestamptz,
  recebimento_ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth users can read employee_documents" ON public.employee_documents FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can insert employee_documents" ON public.employee_documents FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can update employee_documents" ON public.employee_documents FOR UPDATE USING (auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete employee_documents" ON public.employee_documents FOR DELETE USING (auth.uid() IS NOT NULL);

CREATE INDEX idx_employee_documents_employee_id ON public.employee_documents(employee_id);

-- 4. Create storage bucket for employee documents
INSERT INTO storage.buckets (id, name, public) VALUES ('employee-documents', 'employee-documents', false);

CREATE POLICY "Auth users can upload employee documents" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'employee-documents' AND auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can read employee documents" ON storage.objects FOR SELECT USING (bucket_id = 'employee-documents' AND auth.uid() IS NOT NULL);
CREATE POLICY "Auth users can delete employee documents" ON storage.objects FOR DELETE USING (bucket_id = 'employee-documents' AND auth.uid() IS NOT NULL);
