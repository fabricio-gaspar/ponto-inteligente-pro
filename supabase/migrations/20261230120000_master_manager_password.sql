-- Extend the existing reset authorization to active organization managers.
-- Authorization and audit for customer manager password changes.
-- No password or password-derived value is stored in this audit.
CREATE OR REPLACE FUNCTION public.master_customer_password_prepare(p_organization_id uuid, p_email text, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid;
  target uuid;
  reason text := btrim(coalesce(p_reason, ''));
BEGIN
  actor := master_private.require_permission('customers.access');
  IF length(reason) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'Informe o motivo da alteração.' USING ERRCODE='22023';
  END IF;
  SELECT u.id INTO target
    FROM auth.users u JOIN public.organization_memberships m ON m.user_id=u.id
   WHERE lower(u.email)=lower(btrim(p_email))
     AND m.organization_id=p_organization_id AND m.ativo AND m.role IN ('owner','admin','manager');
  IF target IS NULL THEN
    RAISE EXCEPTION 'Gestor ou administrador ativo não encontrado nesta organização.' USING ERRCODE='22023';
  END IF;
  IF target=actor OR EXISTS (SELECT 1 FROM master_private.staff WHERE user_id=target AND active)
     OR (SELECT count(*) FROM public.organization_memberships WHERE user_id=target AND ativo) <> 1 THEN
    RAISE EXCEPTION 'Esta conta possui acesso Master ou a outras organizações. Use a recuperação individual de senha.' USING ERRCODE='42501';
  END IF;
  PERFORM master_private.log_event(actor,'customer.password_reset_requested','user',target,p_organization_id,NULL,jsonb_build_object('reason',reason));
  RETURN target;
END;
$$;
