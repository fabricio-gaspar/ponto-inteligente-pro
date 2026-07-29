import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useOrganization } from '@/contexts/OrganizationContext';
import { organizationStorageKey } from '@/services/organizationScope';

export interface OrganizationCompany {
  id: string;
  nome: string;
  rep_config: Record<string, unknown> | null;
}

export function useOrganizationCompanies() {
  const { activeOrganizationId } = useOrganization();
  const [companies, setCompanies] = useState<OrganizationCompany[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!activeOrganizationId) {
      setCompanies([]);
      setActiveCompanyId('');
      setLoading(false);
      return;
    }

    setLoading(true);
    const { data, error } = await supabase
      .from('companies')
      .select('id, nome, rep_config')
      .eq('organization_id', activeOrganizationId)
      .eq('ativo', true)
      .order('nome');
    if (error) {
      setLoading(false);
      throw error;
    }

    const available = (data || []) as OrganizationCompany[];
    const storageKey = organizationStorageKey(
      'ponto:active-company',
      activeOrganizationId,
    );
    const persisted = localStorage.getItem(storageKey);
    const nextId = available.some(({ id }) => id === persisted)
      ? persisted || ''
      : available[0]?.id || '';
    setCompanies(available);
    setActiveCompanyId(nextId);
    if (nextId) localStorage.setItem(storageKey, nextId);
    setLoading(false);
  }, [activeOrganizationId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const selectCompany = useCallback((companyId: string) => {
    if (!activeOrganizationId || !companies.some(({ id }) => id === companyId)) {
      throw new Error('Estabelecimento indisponível para a organização ativa.');
    }
    localStorage.setItem(
      organizationStorageKey('ponto:active-company', activeOrganizationId),
      companyId,
    );
    setActiveCompanyId(companyId);
  }, [activeOrganizationId, companies]);

  const activeCompany = useMemo(
    () => companies.find(({ id }) => id === activeCompanyId) || null,
    [activeCompanyId, companies],
  );

  return {
    companies,
    activeCompany,
    activeCompanyId,
    loading,
    selectCompany,
    reload,
  };
}
