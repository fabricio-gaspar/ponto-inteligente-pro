import { useEffect, useState } from 'react';
import { useOrganization } from '@/contexts/OrganizationContext';
import { safeBrandImage } from '@/services/brandImage';

interface SystemConfig {
  systemTitle: string;
  timezone: string;
  timeFormat: '24h' | '12h';
  language: string;
  logo: string | null;
}

const defaultConfig: SystemConfig = {
  systemTitle: 'PontoWeb Pro',
  timezone: 'America/Sao_Paulo',
  timeFormat: '24h',
  language: 'pt-BR',
  logo: null,
};

const eventName = 'pontowebpro-system-config-changed';
const configKey = (organizationId: string) => `pontowebpro_geral_config:${organizationId}`;

function readConfig(organizationId: string | null): SystemConfig {
  if (!organizationId) return defaultConfig;
  try {
    const saved = localStorage.getItem(configKey(organizationId));
    if (!saved) return defaultConfig;
    const parsed = { ...defaultConfig, ...JSON.parse(saved) };
    return { ...parsed, logo: safeBrandImage(parsed.logo) };
  } catch {
    return defaultConfig;
  }
}

export function useSystemConfig() {
  const { activeOrganizationId } = useOrganization();
  const [state, setState] = useState(() => ({ organizationId: activeOrganizationId, config: readConfig(activeOrganizationId) }));
  // Avoid showing the previous organization's name or logo before effects run.
  const config = state.organizationId === activeOrganizationId ? state.config : readConfig(activeOrganizationId);

  useEffect(() => {
    const refresh = () => setState({ organizationId: activeOrganizationId, config: readConfig(activeOrganizationId) });
    refresh();
    window.addEventListener(eventName, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(eventName, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [activeOrganizationId]);

  const updateConfig = (updates: Partial<SystemConfig>) => {
    if (!activeOrganizationId) throw new Error('Selecione uma organização antes de salvar.');
    if (updates.logo != null && !safeBrandImage(updates.logo)) {
      throw new Error('Selecione uma imagem PNG, JPG ou WebP válida.');
    }
    const newConfig = { ...readConfig(activeOrganizationId), ...updates };
    localStorage.setItem(configKey(activeOrganizationId), JSON.stringify(newConfig));
    setState({ organizationId: activeOrganizationId, config: newConfig });
    window.dispatchEvent(new Event(eventName));
  };

  return { config, updateConfig };
}
