import { useEffect, useState } from 'react';
import { useOrganization } from '@/contexts/OrganizationContext';

export interface AppearanceConfig {
  primaryColor: string;
  darkMode: boolean;
  fontSize: 'small' | 'medium' | 'large';
}

export const defaultAppearance: AppearanceConfig = {
  primaryColor: '210 10% 26%', darkMode: false, fontSize: 'medium',
};
const eventName = 'pontowebpro-appearance-changed';
const key = (organizationId: string) => 'pontowebpro_aparencia_config:' + organizationId;

export function readAppearance(organizationId: string | null): AppearanceConfig {
  if (!organizationId) return defaultAppearance;
  try {
    const saved = JSON.parse(localStorage.getItem(key(organizationId)) || '{}') as Partial<AppearanceConfig>;
    return {
      primaryColor: typeof saved.primaryColor === 'string' && /^\d{1,3} \d{1,3}% \d{1,3}%$/.test(saved.primaryColor)
        ? saved.primaryColor : defaultAppearance.primaryColor,
      darkMode: typeof saved.darkMode === 'boolean' ? saved.darkMode : defaultAppearance.darkMode,
      fontSize: saved.fontSize === 'small' || saved.fontSize === 'large' ? saved.fontSize : 'medium',
    };
  } catch { return defaultAppearance; }
}

export function useAppearanceConfig() {
  const { activeOrganizationId } = useOrganization();
  const [state, setState] = useState(() => ({ id: activeOrganizationId, value: readAppearance(activeOrganizationId) }));
  const value = state.id === activeOrganizationId ? state.value : readAppearance(activeOrganizationId);
  useEffect(() => {
    const refresh = () => setState({ id: activeOrganizationId, value: readAppearance(activeOrganizationId) });
    refresh();
    window.addEventListener(eventName, refresh);
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener(eventName, refresh); window.removeEventListener('storage', refresh); };
  }, [activeOrganizationId]);
  const save = (config: AppearanceConfig) => {
    if (!activeOrganizationId) throw new Error('Selecione uma organização antes de salvar.');
    localStorage.setItem(key(activeOrganizationId), JSON.stringify(config));
    setState({ id: activeOrganizationId, value: config });
    window.dispatchEvent(new Event(eventName));
  };
  return { config: value, save, hasOrganization: Boolean(activeOrganizationId) };
}

export function useApplyAppearance() {
  const { config } = useAppearanceConfig();
  useEffect(() => {
    const root = document.documentElement;
    const previousPrimary = root.style.getPropertyValue('--primary');
    const previousSize = root.style.fontSize;
    const previousDark = root.classList.contains('dark');
    root.style.setProperty('--primary', config.primaryColor);
    root.style.fontSize = { small: '14px', medium: '16px', large: '18px' }[config.fontSize];
    root.classList.toggle('dark', config.darkMode);
    return () => {
      if (previousPrimary) root.style.setProperty('--primary', previousPrimary);
      else root.style.removeProperty('--primary');
      root.style.fontSize = previousSize;
      root.classList.toggle('dark', previousDark);
    };
  }, [config.primaryColor, config.darkMode, config.fontSize]);
}
