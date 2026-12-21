-- Only the service handling an authenticated administrator and the current
-- device may call this function. The status and audit record commit together.
CREATE OR REPLACE FUNCTION public.disconnect_kiosk_device(
  p_organization_id uuid,
  p_device_id uuid,
  p_actor_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_device_id uuid;
BEGIN
  -- Recheck and lock the actor's authorization within the same transaction.
  PERFORM 1 FROM public.platform_administrators
    WHERE user_id = p_actor_id FOR SHARE;
  IF NOT FOUND THEN
    PERFORM 1 FROM public.organization_memberships
      WHERE organization_id = p_organization_id
        AND user_id = p_actor_id
        AND ativo = true
        AND role IN ('owner', 'admin')
      FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Sem permissão para desconectar o quiosque.' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.kiosk_devices
    SET status = 'revoked', updated_at = now()
    WHERE id = p_device_id AND organization_id = p_organization_id AND status = 'active'
    RETURNING id INTO v_device_id;
  IF v_device_id IS NULL THEN
    RETURN false;
  END IF;

  INSERT INTO public.audit_logs (organization_id, action, entity_type, entity_id, user_id, details)
    VALUES (p_organization_id, 'KIOSK_DEVICE_REVOKED', 'kiosk_device', v_device_id::text,
      p_actor_id, jsonb_build_object('source', 'kiosk_disconnect'));
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.disconnect_kiosk_device(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.disconnect_kiosk_device(uuid, uuid, uuid) TO service_role;
