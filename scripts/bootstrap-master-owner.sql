\set ON_ERROR_STOP on
-- Execute only in the target environment after the Master migration is approved.
-- Required psql variables: master_email, master_name. No password is accepted.
BEGIN;
SELECT pg_advisory_xact_lock(hashtextextended('wf-master-owner-bootstrap',0));
SELECT set_config('master.bootstrap.email', :'master_email', true);
SELECT set_config('master.bootstrap.name', :'master_name', true);
DO $$
DECLARE v_user uuid; v_count integer; v_name text := btrim(current_setting('master.bootstrap.name'));
BEGIN
  IF EXISTS (SELECT 1 FROM master_private.staff WHERE role='owner' AND active) THEN
    RAISE EXCEPTION 'Já existe um proprietário Master ativo; use o gerenciamento de equipe.';
  END IF;
  IF length(v_name) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Nome de proprietário inválido.'; END IF;
  SELECT count(*) INTO v_count FROM auth.users WHERE lower(email)=lower(btrim(current_setting('master.bootstrap.email')));
  IF v_count<>1 THEN RAISE EXCEPTION 'É necessária uma conta existente e única para o proprietário.'; END IF;
  SELECT id INTO v_user FROM auth.users WHERE lower(email)=lower(btrim(current_setting('master.bootstrap.email')));
  INSERT INTO master_private.staff(user_id,display_name,role,active) VALUES(v_user,v_name,'owner',true)
    ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,role='owner',active=true,updated_at=now();
  PERFORM master_private.log_event(v_user,'staff.bootstrap','staff',v_user,NULL,NULL,jsonb_build_object('role','owner','active',true));
END;
$$;
COMMIT;
