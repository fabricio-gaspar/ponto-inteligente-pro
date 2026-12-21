import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import AparenciaConfig from '@/pages/config/AparenciaConfig';
import GeralConfig from '@/pages/config/GeralConfig';
import Integracoes from '@/pages/config/Integracoes';
import { defaultAppearance } from '@/hooks/useAppearanceConfig';

const toast = vi.hoisted(() => vi.fn());
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/config/PeriodExports', () => ({ PeriodExports: ({ companyId }: { companyId: string }) => <p>Exportação: {companyId}</p> }));
vi.mock('@/hooks/useOrganizationCompanies', () => ({ useOrganizationCompanies: () => ({
  companies: [{ id: 'empresa-ficticia', nome: 'Empresa fictícia' }], activeCompanyId: 'empresa-ficticia', selectCompany: vi.fn(), loading: false,
}) }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: 'org-ficticia' }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
afterEach(() => { cleanup(); localStorage.clear(); toast.mockClear(); });

it('identifica e aplica a verdadeira cor padrão na organização ativa', () => {
  render(<AparenciaConfig />);
  expect(screen.getByRole('button', { name: 'Grafite (Padrão)' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Azul' }));
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
  expect(JSON.parse(localStorage.getItem('pontowebpro_aparencia_config:org-ficticia')!).primaryColor).toBe('217 91% 60%');
  fireEvent.click(screen.getByRole('button', { name: 'Grafite (Padrão)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
  expect(JSON.parse(localStorage.getItem('pontowebpro_aparencia_config:org-ficticia')!).primaryColor).toBe(defaultAppearance.primaryColor);
});

it('não apresenta o serviço facial como conectado nem anuncia provedor incorreto', () => {
  render(<Integracoes />);
  expect(screen.getByText('Reconhecimento facial')).toBeInTheDocument();
  expect(screen.getByText('Verificação necessária')).toBeInTheDocument();
  expect(screen.getByText(/não verifica a conexão em tempo real/i)).toBeInTheDocument();
  expect(screen.queryByText(/AWS Face Liveness/i)).not.toBeInTheDocument();
  expect(screen.getByText('Exportação: empresa-ficticia')).toBeInTheDocument();
});

it('salva a identificação geral apenas no navegador da organização ativa', () => {
  render(<GeralConfig />);
  fireEvent.change(screen.getByLabelText('Nome do Sistema'), { target: { value: 'Empresa fictícia' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(JSON.parse(localStorage.getItem('pontowebpro_geral_config:org-ficticia')!).systemTitle).toBe('Empresa fictícia');
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Preferências salvas', description: expect.stringContaining('neste navegador') }));
});
