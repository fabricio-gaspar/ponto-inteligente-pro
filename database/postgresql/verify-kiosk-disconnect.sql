-- Called by verify.sql inside its disposable transaction, after tenant fixtures exist.
DO $$
BEGIN
  IF has_function_privilege('anon', 'public.disconnect_kiosk_device(uuid,uuid,uuid)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.disconnect_kiosk_device(uuid,uuid,uuid)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.disconnect_kiosk_device(uuid,uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Permissões indevidas para desconexão de quiosque';
  END IF;
END $$;

INSERT INTO public.kiosk_devices (id, organization_id, name, secret_hash, status) VALUES
  ('40000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000001', 'Teste A', repeat('a', 64), 'active'),
  ('40000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000002', 'Teste B', repeat('b', 64), 'active');
SET LOCAL ROLE service_role;
DO $$
DECLARE result boolean;
BEGIN
  BEGIN
    PERFORM public.disconnect_kiosk_device('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000003');
    RAISE EXCEPTION 'Operador conseguiu desconectar quiosque';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.disconnect_kiosk_device('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'Proprietário de outra organização conseguiu desconectar quiosque';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  result := public.disconnect_kiosk_device('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000001');
  IF result OR NOT EXISTS (SELECT 1 FROM public.kiosk_devices WHERE id='40000000-0000-4000-8000-000000000012' AND status='active') THEN
    RAISE EXCEPTION 'Foi alterado um quiosque de outra organização';
  END IF;
  result := public.disconnect_kiosk_device('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000001');
  IF NOT result OR NOT EXISTS (SELECT 1 FROM public.kiosk_devices WHERE id='40000000-0000-4000-8000-000000000011' AND status='revoked') THEN
    RAISE EXCEPTION 'Desconexão autorizada não ocorreu';
  END IF;
  IF (SELECT count(*) FROM public.audit_logs WHERE action='KIOSK_DEVICE_REVOKED' AND entity_id='40000000-0000-4000-8000-000000000011' AND user_id='10000000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'A auditoria da desconexão não foi gravada';
  END IF;
  result := public.disconnect_kiosk_device('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000001');
  IF result OR (SELECT count(*) FROM public.audit_logs WHERE action='KIOSK_DEVICE_REVOKED' AND entity_id='40000000-0000-4000-8000-000000000011') <> 1 THEN
    RAISE EXCEPTION 'Repetição da desconexão alterou o estado ou a auditoria';
  END IF;
END $$;
RESET ROLE;

-- The platform owner may also manage a customer's device.
INSERT INTO public.platform_administrators (user_id) VALUES ('10000000-0000-4000-8000-000000000002');
INSERT INTO public.kiosk_devices (id, organization_id, name, secret_hash, status) VALUES
  ('40000000-0000-4000-8000-000000000013', '20000000-0000-4000-8000-000000000001', 'Teste administrador', repeat('c', 64), 'active');
SET LOCAL ROLE service_role;
DO $$
BEGIN
  IF NOT public.disconnect_kiosk_device('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'Administrador da plataforma não conseguiu desconectar quiosque';
  END IF;
END $$;
RESET ROLE;

-- A failed audit insert must roll back the device update as part of the call.
REVOKE INSERT ON public.audit_logs FROM service_role;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  BEGIN
    PERFORM public.disconnect_kiosk_device('20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000002');
    RAISE EXCEPTION 'Desconexão deveria falhar quando a auditoria falha';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  IF NOT EXISTS (SELECT 1 FROM public.kiosk_devices WHERE id='40000000-0000-4000-8000-000000000012' AND status='active') THEN
    RAISE EXCEPTION 'Falha de auditoria deixou o quiosque revogado';
  END IF;
END $$;
RESET ROLE;
GRANT INSERT ON public.audit_logs TO service_role;

-- Keep subsequent tenant-isolation tests independent of these fixtures.
DELETE FROM public.platform_administrators WHERE user_id='10000000-0000-4000-8000-000000000002';
DELETE FROM public.kiosk_devices WHERE id IN (
  '40000000-0000-4000-8000-000000000011',
  '40000000-0000-4000-8000-000000000012',
  '40000000-0000-4000-8000-000000000013'
);
