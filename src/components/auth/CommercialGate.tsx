import { useQuery } from '@tanstack/react-query';
import { useOrganization } from '@/contexts/OrganizationContext';
import { loadCommercialState } from '@/services/commercialAccessService';
import { getFeatureAccessMessage, type CommercialFeature } from '@/lib/commercial';
export function CommercialGate({ feature, children }: { feature: CommercialFeature; children: React.ReactNode }) {
  const { activeOrganizationId } = useOrganization();
  const query = useQuery({ queryKey: ['commercial', activeOrganizationId], queryFn: loadCommercialState, staleTime: 0 });
  if (query.isPending) return <p className="p-6">Verificando assinatura...</p>;
  if (query.isError || !query.data.enabledFeatures.includes(feature)) return <div className="p-6"><h1 className="text-xl font-bold">Recurso indisponível no plano atual</h1><p>{getFeatureAccessMessage(feature)}</p></div>;
  return <>{children}</>;
}
