import { supabase } from '@/integrations/supabase/client';
import { requireActiveOrganizationId } from './organizationScope';
import { getCommercialPlanState, getFeatureAccessMessage, type CommercialContextInput, type CommercialFeature } from '@/lib/commercial';
export async function loadCommercialState() {
  const { data, error } = await supabase.functions.invoke<CommercialContextInput>('commercial-status', { body: { organizationId: requireActiveOrganizationId() } });
  if (error || !data) throw new Error('Não foi possível verificar a assinatura.');
  return getCommercialPlanState(data);
}
export async function requireCommercialFeature(feature: CommercialFeature) {
  const state = await loadCommercialState();
  if (!state.enabledFeatures.includes(feature)) throw new Error(getFeatureAccessMessage(feature));
}
