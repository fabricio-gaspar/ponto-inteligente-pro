import { useState, useEffect } from 'react';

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

export function useSystemConfig() {
  const [config, setConfig] = useState<SystemConfig>(defaultConfig);

  useEffect(() => {
    const saved = localStorage.getItem('pontowebpro_geral_config');
    const logo = localStorage.getItem('pontowebpro_logo');
    if (saved) {
      setConfig({ ...defaultConfig, ...JSON.parse(saved), logo });
    } else {
      setConfig({ ...defaultConfig, logo });
    }
  }, []);

  const updateConfig = (updates: Partial<SystemConfig>) => {
    const newConfig = { ...config, ...updates };
    setConfig(newConfig);
    const { logo, ...rest } = newConfig;
    localStorage.setItem('pontowebpro_geral_config', JSON.stringify(rest));
    if (updates.logo !== undefined) {
      if (updates.logo) {
        localStorage.setItem('pontowebpro_logo', updates.logo);
      } else {
        localStorage.removeItem('pontowebpro_logo');
      }
    }
  };

  return { config, updateConfig };
}
