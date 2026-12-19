-- Geração prospectiva, somente para estabelecimentos brasileiros ativos.
-- Exclusões manuais deixam uma referência para que o trabalho não recrie a data.
CREATE SCHEMA IF NOT EXISTS holiday_private;
REVOKE ALL ON SCHEMA holiday_private FROM PUBLIC, anon, authenticated;
CREATE TABLE holiday_private.generated_dates (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  holiday_date date NOT NULL,
  holiday_id uuid REFERENCES public.holidays(id) ON DELETE SET NULL,
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id, holiday_date)
);
REVOKE ALL ON holiday_private.generated_dates FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.sync_fixed_holidays() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE company record; entry record; yr integer; today_local date; target_date date; new_id uuid; created integer := 0;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('ponto-fixed-holidays', 0)) THEN
    RETURN jsonb_build_object('busy', true, 'created', 0);
  END IF;
  FOR company IN
    SELECT c.id, c.organization_id, c.estado, c.cidade,
      coalesce((SELECT z.name FROM pg_catalog.pg_timezone_names z WHERE z.name = o.timezone LIMIT 1), 'America/Sao_Paulo') AS zone
    FROM public.companies c JOIN public.organizations o ON o.id = c.organization_id
    WHERE c.ativo AND lower(o.status) IN ('active','ativa') AND lower(btrim(c.pais)) IN ('brasil','brazil','br')
    ORDER BY c.organization_id, c.id
  LOOP
    today_local := (now() AT TIME ZONE company.zone)::date;
    FOR yr IN extract(year FROM today_local)::integer..(extract(year FROM today_local)::integer + 1) LOOP
      FOR entry IN
        SELECT * FROM (VALUES
          (1,1,'Confraternização Universal','Lei federal 662/1949'),
          (4,21,'Tiradentes','Lei federal 662/1949'),
          (5,1,'Dia do Trabalho','Lei federal 662/1949'),
          (9,7,'Independência do Brasil','Lei federal 662/1949'),
          (10,12,'Nossa Senhora Aparecida','Lei federal 6802/1980'),
          (11,2,'Finados','Lei federal 662/1949'),
          (11,15,'Proclamação da República','Lei federal 662/1949'),
          (11,20,'Dia Nacional de Zumbi e da Consciência Negra','Lei federal 14759/2023'),
          (12,25,'Natal','Lei federal 662/1949')
        ) AS dates(month_number,day_number,description,source)
        UNION ALL
        SELECT 7,9,'Revolução Constitucionalista','Lei estadual SP 9497/1997' WHERE upper(btrim(company.estado)) = 'SP'
        UNION ALL
        SELECT 8,16,'Aniversário de São Roque','Calendários TRT15 de São Roque' WHERE upper(btrim(company.estado)) = 'SP' AND translate(lower(btrim(company.cidade)), 'ãáâàéêíóôõúç', 'aaaaeeiooouc') = 'sao roque'
      LOOP
        target_date := make_date(yr, entry.month_number, entry.day_number);
        IF target_date < today_local OR EXISTS (
          SELECT 1 FROM public.period_closures p WHERE p.organization_id = company.organization_id AND (p.company_id IS NULL OR p.company_id = company.id)
            AND p.status = 'closed' AND target_date BETWEEN p.starts_on AND p.ends_on
        ) OR EXISTS (
          SELECT 1 FROM holiday_private.generated_dates g WHERE g.company_id = company.id AND g.holiday_date = target_date
        ) OR EXISTS (
          SELECT 1 FROM public.holidays h WHERE h.organization_id = company.organization_id AND h.data = target_date AND (h.empresa_id IS NULL OR h.empresa_id = company.id)
        ) THEN CONTINUE; END IF;
        INSERT INTO public.holidays (organization_id, empresa_id, data, descricao)
          VALUES (company.organization_id, company.id, target_date, entry.description) RETURNING id INTO new_id;
        INSERT INTO holiday_private.generated_dates(company_id, holiday_date, holiday_id, source)
          VALUES (company.id, target_date, new_id, entry.source);
        INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, details)
          VALUES (company.organization_id, 'holiday.generated', 'holiday', new_id::text,
            jsonb_build_object('companyId', company.id, 'date', target_date, 'source', entry.source));
        created := created + 1;
      END LOOP;
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('busy', false, 'created', created);
END;
$$;
REVOKE ALL ON FUNCTION public.sync_fixed_holidays() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_fixed_holidays() TO service_role;
