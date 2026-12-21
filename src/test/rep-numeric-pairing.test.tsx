import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import RepConfig from '@/pages/config/RepConfig';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  toast: vi.fn(),
  organization: { slug: 'ceasa-embalagens', domain_slug: 'seasaembalagens' as string | null },
  company: { id: 'company', nome: 'Seasa', rep_config: {} },
}));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/TenantAccessLinks', () => ({ TenantAccessLinks: () => null }));
vi.mock('@/components/GeofenceMap', () => ({ GeofenceMap: () => null }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: 'org', activeOrganization: mocks.organization }) }));
vi.mock('@/hooks/useOrganizationCompanies', () => ({ useOrganizationCompanies: () => ({
  companies: [mocks.company], activeCompany: mocks.company, activeCompanyId: 'company', selectCompany: vi.fn(), loading: false,
}) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/services/kioskDeviceService', () => ({ getKioskDeviceCredentials: () => null, deactivateKioskDevice: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  functions: { invoke: mocks.invoke },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { plan: 'pro' } }) }) }) }),
} }));

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  mocks.invoke.mockReset();
  mocks.organization.slug = 'ceasa-embalagens';
  mocks.organization.domain_slug = 'seasaembalagens';
  mocks.invoke.mockImplementation(async (_name, { body }) => body.action === 'device-list'
    ? { data: [], error: null }
    : { data: { code: '01234567', expiresAt: '2030-01-01T12:05:00Z' }, error: null });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('solicita e exibe o código numérico sem perder o zero inicial', async () => {
  render(<RepConfig />);
  fireEvent.change(screen.getByPlaceholderText('Ex.: Recepção da matriz'), { target: { value: 'Recepção' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gerar código de vinculação' }));
  expect(await screen.findByText('01234567')).toBeInTheDocument();
  expect(mocks.invoke).toHaveBeenCalledWith('access-admin', expect.objectContaining({
    body: expect.objectContaining({ action: 'device-pair-numeric', deviceName: 'Recepção' }),
  }));
  expect(screen.getByText('https://seasaembalagens-quiosque.wfponto.com.br/')).toBeInTheDocument();
});
