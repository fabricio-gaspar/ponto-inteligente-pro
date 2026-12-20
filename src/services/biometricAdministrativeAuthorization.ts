import { supabase } from '@/integrations/supabase/client';

// Contrato pendente no backend; os tipos gerados serão atualizados quando a RPC existir.
type AdministrativeRpc = (name: 'set_biometric_administrative_authorization', args: {
  p_organization_id: string;
  p_employee_id: string;
  p_authorize: boolean;
  p_legal_basis: string | null;
  p_revocation_reason: string | null;
}) => PromiseLike<{ error: { message: string } | null }>;

export async function setBiometricAdministrativeAuthorization(organizationId: string, employeeId: string, authorize: boolean, justification: string) {
  const rpc = supabase.rpc.bind(supabase) as unknown as AdministrativeRpc;
  const { error } = await rpc('set_biometric_administrative_authorization', {
    p_organization_id: organizationId,
    p_employee_id: employeeId,
    p_authorize: authorize,
    p_legal_basis: authorize ? justification : null,
    p_revocation_reason: authorize ? null : justification,
  });
  if (error) throw error;
}
