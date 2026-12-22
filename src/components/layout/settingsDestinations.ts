export const companySettings = [
  { title: 'Geral', href: '/config/geral' },
  { title: 'Aparência', href: '/config/aparencia' },
  { title: 'Jornada e dispositivos', href: '/config/rep' },
  { title: 'Biometria facial', href: '/config/biometria' },
  { title: 'Cálculo de extras', href: '/config/extras' },
  { title: 'Controle de acesso', href: '/config/usuarios' },
  { title: 'Integrações', href: '/config/integracoes' },
  { title: 'Backup e dados', href: '/config/backup' },
] as const;

export const isCompanySettingsPath = (path: string) =>
  companySettings.some(({ href }) => path === href || path.startsWith(`${href}/`));
