\set ON_ERROR_STOP on
-- Run only in a disposable database containing 001-compatibility through 004-security,
-- before applying the employment history migration. All fixtures and DDL roll back.
BEGIN;
INSERT INTO auth.users (id,email) VALUES
 ('10000000-0000-4000-8000-000000000001','owner-a@example.test'),
 ('10000000-0000-4000-8000-000000000002','owner-b@example.test'),
 ('10000000-0000-4000-8000-000000000003','operator-a@example.test');
INSERT INTO public.organizations(id,nome,slug) VALUES
 ('20000000-0000-4000-8000-000000000001','Tenant A','test-a'),
 ('20000000-0000-4000-8000-000000000002','Tenant B','test-b');
INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','owner'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','owner'),
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','operator');
INSERT INTO public.companies(id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo,organization_id) VALUES
 ('40000000-0000-4000-8000-000000000001','Empresa A','CNPJ','00000000000001','Teste','Direção','20000000-0000-4000-8000-000000000001'),
 ('40000000-0000-4000-8000-000000000002','Empresa B','CNPJ','00000000000002','Teste','Direção','20000000-0000-4000-8000-000000000002');
INSERT INTO public.organization_subscriptions(organization_id,plan,status,employee_limit) VALUES
 ('20000000-0000-4000-8000-000000000001','trial','trialing',50),
 ('20000000-0000-4000-8000-000000000002','trial','trialing',50);
INSERT INTO public.schedules(id,numero,descricao,tipo,empresa_id,config,organization_id) VALUES
 ('50000000-0000-4000-8000-000000000001','1','Teste','SEMANAL','40000000-0000-4000-8000-000000000001','{}','20000000-0000-4000-8000-000000000001');
INSERT INTO public.employees(id,nome,cpf,matricula,empresa_id,horario_id,organization_id,ativo,data_admissao,data_demissao,motivo_demissao) VALUES
 ('30000000-0000-4000-8000-000000000001','Teste','00000000000','QA-1','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',false,'2020-01-01','2024-01-01','Primeiro');
\ir ../supabase/migrations/20261218000000_employee_employment_history.sql
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM public.employee_employment_history WHERE employee_id='30000000-0000-4000-8000-000000000001' AND source='baseline' AND data_demissao='2024-01-01' AND motivo_demissao='Primeiro') THEN
   RAISE EXCEPTION 'Migração não preservou desligamento existente';
 END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
UPDATE public.employees SET ativo=true,data_demissao=NULL,motivo_demissao=NULL WHERE id='30000000-0000-4000-8000-000000000001';
UPDATE public.employees SET ativo=false,data_demissao='2025-01-01',motivo_demissao='Segundo' WHERE id='30000000-0000-4000-8000-000000000001';
UPDATE public.employees SET ativo=true,data_demissao=NULL,motivo_demissao=NULL WHERE id='30000000-0000-4000-8000-000000000001';
DO $$ BEGIN
 IF (SELECT count(*) FROM public.employee_employment_history WHERE employee_id='30000000-0000-4000-8000-000000000001') <> 4 THEN RAISE EXCEPTION 'Histórico incompleto'; END IF;
 IF (SELECT count(*) FROM public.employee_employment_history WHERE motivo_demissao IN ('Primeiro','Segundo')) <> 2 THEN RAISE EXCEPTION 'Desligamentos não preservados'; END IF;
 IF has_table_privilege(current_user,'public.employee_employment_history','INSERT') OR has_table_privilege(current_user,'public.employee_employment_history','UPDATE') OR has_table_privilege(current_user,'public.employee_employment_history','DELETE') THEN RAISE EXCEPTION 'Histórico permite escrita direta'; END IF;
 BEGIN
  UPDATE public.employees SET data_demissao='2026-01-01' WHERE id='30000000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'Estado ativo com desligamento aceito';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.employees SET ativo=false,data_demissao='2019-01-01' WHERE id='30000000-0000-4000-8000-000000000001';
  RAISE EXCEPTION 'Data anterior à admissão aceita';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.employees SET ativo=false,data_demissao='2026-01-01' WHERE id='30000000-0000-4000-8000-000000000001';
  RAISE EXCEPTION USING ERRCODE='PQA01';
 EXCEPTION WHEN SQLSTATE 'PQA01' THEN NULL; END;
 IF (SELECT count(*) FROM public.employee_employment_history WHERE employee_id='30000000-0000-4000-8000-000000000001') <> 4 THEN RAISE EXCEPTION 'Histórico não foi revertido com alteração'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
DO $$ DECLARE changed integer; BEGIN
 IF EXISTS(SELECT FROM public.employee_employment_history) THEN RAISE EXCEPTION 'Histórico acessível a outra organização'; END IF;
 UPDATE public.employees SET ativo=false WHERE id='30000000-0000-4000-8000-000000000001'; GET DIAGNOSTICS changed = ROW_COUNT;
 IF changed <> 0 THEN RAISE EXCEPTION 'Funcionário alterado por outra organização'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
DO $$ BEGIN IF EXISTS(SELECT FROM public.employee_employment_history) THEN RAISE EXCEPTION 'Histórico acessível a operador'; END IF; END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Migração de dados existentes, ciclos, validação, atomicidade e RLS verificados.' AS resultado;
