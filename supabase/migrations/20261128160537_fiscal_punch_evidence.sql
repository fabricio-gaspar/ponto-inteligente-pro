CREATE SCHEMA IF NOT EXISTS fiscal_private;
REVOKE ALL ON SCHEMA fiscal_private FROM PUBLIC, anon, authenticated;

CREATE TABLE fiscal_private.punch_facts (
  punch_id uuid PRIMARY KEY REFERENCES public.punches(id),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  nsr bigint NOT NULL,
  marked_on date NOT NULL,
  type7 text,
  UNIQUE (company_id, nsr)
);

-- Keep the offset at each instant, including historical DST changes.
CREATE FUNCTION fiscal_private.dh(t timestamptz, zone text) RETURNS text
LANGUAGE sql STABLE STRICT SET search_path = pg_catalog AS $$
  SELECT to_char(t AT TIME ZONE zone, 'YYYY-MM-DD"T"HH24:MI":00"')
    || CASE WHEN mins < 0 THEN '-' ELSE '+' END
    || lpad((abs(mins)/60)::text,2,'0') || lpad((abs(mins)%60)::text,2,'0')
  FROM (SELECT (extract(epoch FROM ((t AT TIME ZONE zone) - (t AT TIME ZONE 'UTC')))/60)::int AS mins) z;
$$;

CREATE FUNCTION fiscal_private.capture_punch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, extensions, public AS $$
DECLARE
  zone text;
  cpf text;
  previous_line text;
  prefix text;
  mark text;
BEGIN
  SELECT o.timezone, regexp_replace(e.cpf, '[.-]', '', 'g') INTO zone, cpf
    FROM public.organizations o JOIN public.employees e ON e.organization_id=o.id
    WHERE o.id=NEW.organization_id AND e.id=NEW.employee_id;
  IF NEW.nsr IS NULL OR NEW.empresa_id IS NULL THEN RETURN NEW; END IF;
  zone := coalesce(zone,'America/Sao_Paulo');
  BEGIN
    mark := fiscal_private.dh(NEW.timestamp, zone);
  EXCEPTION WHEN invalid_parameter_value THEN
    zone := 'America/Sao_Paulo';
    mark := fiscal_private.dh(NEW.timestamp, zone);
  END;
  -- record_verified_punch already holds this establishment's transaction lock.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.empresa_id::text,671));
  SELECT f.type7 INTO previous_line FROM public.punches p
    LEFT JOIN fiscal_private.punch_facts f ON f.punch_id=p.id
    WHERE p.empresa_id=NEW.empresa_id AND p.id<>NEW.id AND p.nsr<NEW.nsr
    ORDER BY p.nsr DESC LIMIT 1;
  IF (NOT FOUND OR previous_line IS NOT NULL) AND NEW.nsr BETWEEN 1 AND 999999998
     AND cpf ~ '^[0-9]{11}$' AND NEW.source IN ('web','kiosk','offline') THEN
    prefix := lpad(NEW.nsr::text,9,'0') || '7' || mark || '0' || cpf
      || fiscal_private.dh(NEW.received_at, zone) || '02'
      || CASE WHEN NEW.source='offline' THEN '1' ELSE '0' END;
  END IF;
  INSERT INTO fiscal_private.punch_facts VALUES (NEW.id,NEW.empresa_id,NEW.nsr,
    left(mark,10)::date, prefix || encode(digest(prefix || coalesce(right(previous_line,64),''),'sha256'),'hex'));
  RETURN NEW;
END;
$$;

CREATE TRIGGER capture_fiscal_punch AFTER INSERT ON public.punches
FOR EACH ROW EXECUTE FUNCTION fiscal_private.capture_punch();

-- Administrative events share the recorder's NSR with punches. Store the data
-- at the time of the event. A missing actor is an explicit gap at export.
CREATE TABLE fiscal_private.admin_events (
  company_id uuid NOT NULL REFERENCES public.companies(id), nsr bigint NOT NULL,
  marked_on date NOT NULL, body text, PRIMARY KEY(company_id,nsr)
);

CREATE FUNCTION fiscal_private.log_admin(company uuid, dt text, payload text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE seq bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(company::text,671));
  INSERT INTO public.company_punch_sequences(company_id,last_nsr) VALUES(company,1)
    ON CONFLICT(company_id) DO UPDATE SET last_nsr=public.company_punch_sequences.last_nsr+1,updated_at=now()
    RETURNING last_nsr INTO seq;
  INSERT INTO fiscal_private.admin_events VALUES(company,seq,left(dt,10)::date,
    CASE WHEN seq < 999999999 THEN lpad(seq::text,9,'0')||payload END);
END;
$$;

CREATE FUNCTION fiscal_private.registration_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  c public.companies%ROWTYPE;
  e public.employees%ROWTYPE;
  actor text;
  dt text;
  doc text;
  addr text;
  reg text;
  payload text;
  op text;
  old_dt text;
  old_company uuid;
BEGIN
  IF TG_TABLE_NAME='companies' THEN
    c:=NEW;
    IF NOT c.rep_p THEN RETURN NULL; END IF;
    IF TG_OP='UPDATE' AND OLD.rep_p AND ROW(OLD.nome,OLD.cnpj,OLD.tipo_documento,OLD.endereco,OLD.bairro,OLD.cidade,OLD.estado,
      OLD.rep_config->>'cno',OLD.rep_config->>'caepf') IS NOT DISTINCT FROM ROW(c.nome,c.cnpj,c.tipo_documento,
      c.endereco,c.bairro,c.cidade,c.estado,c.rep_config->>'cno',c.rep_config->>'caepf') THEN RETURN NULL; END IF;
  ELSE
    IF TG_OP='DELETE' THEN e:=OLD; op:='E';
    ELSE
      e:=NEW; op:=CASE WHEN TG_OP='INSERT' THEN 'I' WHEN NOT e.ativo THEN 'E' ELSE 'A' END;
      IF TG_OP='UPDATE' AND ROW(OLD.nome,OLD.cpf,OLD.ativo,OLD.empresa_id) IS NOT DISTINCT FROM
          ROW(e.nome,e.cpf,e.ativo,e.empresa_id) THEN RETURN NULL; END IF;
    END IF;
    IF TG_OP='UPDATE' AND OLD.empresa_id IS DISTINCT FROM NEW.empresa_id THEN
      SELECT c0.id, fiscal_private.dh(clock_timestamp(),coalesce(o.timezone,'America/Sao_Paulo'))
        INTO old_company,old_dt FROM public.companies c0 JOIN public.organizations o ON o.id=c0.organization_id
        WHERE c0.id=OLD.empresa_id AND c0.rep_p;
      op:='I';
      -- Lock both establishments in stable order for simultaneous transfers.
      PERFORM pg_advisory_xact_lock(k) FROM (
        SELECT hashtextextended(v::text,671) k FROM unnest(ARRAY[OLD.empresa_id,NEW.empresa_id]) v ORDER BY 1
      ) locks;
    END IF;
    SELECT * INTO c FROM public.companies WHERE id=e.empresa_id;
    IF NOT c.rep_p AND old_company IS NULL THEN RETURN NULL; END IF;
  END IF;
  SELECT fiscal_private.dh(clock_timestamp(),coalesce(timezone,'America/Sao_Paulo')) INTO dt
    FROM public.organizations WHERE id=c.organization_id;
  SELECT regexp_replace(to_jsonb(u)->'raw_app_meta_data'->>'cpf','[.-]','','g') INTO actor
    FROM auth.users u WHERE u.id=auth.uid();
  IF old_company IS NOT NULL THEN
    doc:=regexp_replace(OLD.cpf,'[.-]','','g');
    PERFORM fiscal_private.log_admin(old_company,old_dt,CASE WHEN actor ~ '^[0-9]{11}$'
      AND doc ~ '^[0-9]{11}$' AND length(OLD.nome) BETWEEN 1 AND 52
      THEN '5'||old_dt||'E0'||doc||rpad(OLD.nome,52)||'    '||actor END);
    IF NOT c.rep_p THEN RETURN NULL; END IF;
  END IF;
  IF actor ~ '^[0-9]{11}$' THEN
    IF TG_TABLE_NAME='companies' THEN
      doc:=upper(regexp_replace(c.cnpj,'[./ -]','','g'));
      addr:=concat_ws(', ',nullif(c.endereco,''),nullif(c.bairro,''),nullif(c.cidade,''),nullif(c.estado,''));
      reg:=coalesce(nullif(c.rep_config->>'cno',''),c.rep_config->>'caepf','');
      IF ((c.tipo_documento='CNPJ' AND doc ~ '^[A-Z0-9]{12}[0-9]{2}$') OR (c.tipo_documento='CPF' AND doc ~ '^[0-9]{11}$'))
        AND length(c.nome) BETWEEN 1 AND 150 AND length(addr) BETWEEN 1 AND 100
        AND (reg='' OR reg ~ '^([0-9]{12}|[0-9]{14})$') THEN
        payload:='2'||dt||rpad(actor,14)||CASE WHEN c.tipo_documento='CNPJ' THEN '1' ELSE '2' END||
          rpad(doc,14)||rpad(reg,14)||rpad(c.nome,150)||rpad(addr,100);
      END IF;
    ELSE
      doc:=regexp_replace(e.cpf,'[.-]','','g');
      IF doc ~ '^[0-9]{11}$' AND length(e.nome) BETWEEN 1 AND 52 THEN
        payload:='5'||dt||op||'0'||doc||rpad(e.nome,52)||'    '||actor;
      END IF;
    END IF;
  END IF;
  PERFORM fiscal_private.log_admin(c.id,dt,payload);
  RETURN NULL;
END;
$$;
CREATE TRIGGER fiscal_company_change AFTER INSERT OR UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION fiscal_private.registration_event();
CREATE TRIGGER fiscal_employee_change AFTER INSERT OR UPDATE OR DELETE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION fiscal_private.registration_event();
-- One consistent database snapshot, including cancelled and pre-migration marks.
CREATE FUNCTION public.afd_punch_period(p_org uuid,p_company uuid,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT coalesce(jsonb_agg(event ORDER BY nsr),'[]'::jsonb) FROM (
    SELECT p.nsr,f.type7 AS event
    FROM public.punches p JOIN public.organizations o ON o.id=p.organization_id
    LEFT JOIN fiscal_private.punch_facts f ON f.punch_id=p.id
    WHERE p.organization_id=p_org AND p.empresa_id=p_company
      AND coalesce(f.marked_on,(p.timestamp AT TIME ZONE coalesce(o.timezone,'America/Sao_Paulo'))::date) BETWEEN p_start AND p_end
    UNION ALL
    SELECT a.nsr,a.body FROM fiscal_private.admin_events a JOIN public.companies c ON c.id=a.company_id
    WHERE c.organization_id=p_org AND a.company_id=p_company AND a.marked_on BETWEEN p_start AND p_end
  ) records;
$$;
REVOKE ALL ON FUNCTION public.afd_punch_period(uuid,uuid,date,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.afd_punch_period(uuid,uuid,date,date) TO service_role;

CREATE FUNCTION public.closure_punch_evidence(p_org uuid,p_company uuid,p_start date,p_end date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.timestamp,r.nsr),'[]'::jsonb) FROM (
    SELECT p.id,p.employee_id,p.timestamp,p.type,p.nsr,p.hash,p.hash_anterior,p.received_at,
           p.source,p.device_id,p.status,p.motivo_cancelamento
    FROM public.punches p JOIN public.organizations o ON o.id=p.organization_id
    WHERE p.organization_id=p_org AND p.empresa_id=p_company
      AND p.timestamp >= (p_start + time '06:00') AT TIME ZONE coalesce(o.timezone,'America/Sao_Paulo')
      AND p.timestamp < ((p_end+1) + time '06:00') AT TIME ZONE coalesce(o.timezone,'America/Sao_Paulo')
  ) r;
$$;
REVOKE ALL ON FUNCTION public.closure_punch_evidence(uuid,uuid,date,date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.closure_punch_evidence(uuid,uuid,date,date) TO service_role;

CREATE TABLE fiscal_private.operational_inputs (
  company_id uuid NOT NULL REFERENCES public.companies(id), event_id uuid NOT NULL,
  input jsonb NOT NULL, PRIMARY KEY(company_id,event_id)
);

-- Trusted infrastructure submits actual clock and service events, including
-- delayed delivery after downtime. Repeated delivery with the same ID is safe.
CREATE FUNCTION public.record_rep_event(p_org uuid,p_company uuid,p_event uuid,p_kind text,
  p_at timestamptz,p_adjusted timestamptz DEFAULT NULL,p_actor_cpf text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE zone text; dt text; entry jsonb; existing jsonb; payload text;
BEGIN
  SELECT coalesce(o.timezone,'America/Sao_Paulo') INTO STRICT zone FROM public.companies c
    JOIN public.organizations o ON o.id=c.organization_id WHERE c.id=p_company AND c.organization_id=p_org AND c.rep_p;
  IF p_event IS NULL OR p_at IS NULL OR p_kind IS NULL OR p_kind NOT IN ('clock','02','07','08') THEN
    RAISE EXCEPTION 'Evento operacional inválido';
  END IF;
  dt:=fiscal_private.dh(p_at,zone);
  IF p_kind='clock' THEN
    IF p_adjusted IS NULL OR p_actor_cpf IS NULL OR p_actor_cpf !~ '^[0-9]{11}$' THEN RAISE EXCEPTION 'Informe ajuste e responsável'; END IF;
    payload:='4'||dt||fiscal_private.dh(p_adjusted,zone)||p_actor_cpf;
  ELSE
    IF p_adjusted IS NOT NULL OR p_actor_cpf IS NOT NULL THEN RAISE EXCEPTION 'Dados incompatíveis com evento'; END IF;
    payload:='6'||dt||p_kind;
  END IF;
  entry:=jsonb_build_array(p_kind,extract(epoch FROM p_at),extract(epoch FROM p_adjusted),p_actor_cpf);
  PERFORM pg_advisory_xact_lock(hashtextextended(p_company::text,671));
  SELECT input INTO existing FROM fiscal_private.operational_inputs WHERE company_id=p_company AND event_id=p_event;
  IF FOUND THEN
    IF existing<>entry THEN RAISE EXCEPTION 'ID de evento já utilizado com dados diferentes'; END IF;
    RETURN;
  END IF;
  INSERT INTO fiscal_private.operational_inputs VALUES(p_company,p_event,entry);
  PERFORM fiscal_private.log_admin(p_company,dt,payload);
END;
$$;
REVOKE ALL ON FUNCTION public.record_rep_event(uuid,uuid,uuid,text,timestamptz,timestamptz,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_rep_event(uuid,uuid,uuid,text,timestamptz,timestamptz,text) TO service_role;
