import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Terminal from '@/pages/Terminal';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), getSession: vi.fn(), signOut: vi.fn(), mode: false, branding: null as { name: string } | null, notFound: false }));
vi.mock('@/hooks/useTenantBranding', () => ({ useTenantBranding: () => ({ branding: mocks.branding, notFound: mocks.notFound }) }));
vi.mock('@/services/tenantHostname', () => ({ resolvePontoHost: () => ({ kind: 'kiosk', slug: 'seasaembalagens' }) }));
vi.mock('@/services/terminalClient', () => ({ terminalClient: { functions: { invoke: mocks.invoke } } }));
vi.mock('@/services/terminalMode', () => ({ isTerminalMode: () => mocks.mode, setTerminalMode: (value: boolean) => { mocks.mode = value; } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: mocks.getSession, signOut: mocks.signOut } } }));
const config = { organizationId: 'org', organizationSlug: 'ceasa-embalagens', organizationDomainSlug: 'seasaembalagens', companyId: 'unit', organizationName: 'Seasa Embalagens', companyName: 'Unidade', timezone: 'America/Sao_Paulo', registrationRequired: false, biometricsRequired: true, locationRequired: false, fullscreenAuto: false, soundEnabled: false, autoReturn: false, returnSeconds: 5 };
const ok = (data: unknown) => ({ data, error: null });
beforeEach(() => { mocks.mode = false; mocks.branding = null; mocks.notFound = false; mocks.invoke.mockReset(); mocks.getSession.mockResolvedValue({ data: { session: null } }); sessionStorage.clear(); });
afterEach(() => { cleanup(); sessionStorage.clear(); });

it('vincula o código ao alias público e aceita o slug interno retornado pelo servidor', async () => {
  let paired = false;
  mocks.invoke.mockImplementation(async (_name, { body }) => {
    if (body.action === 'pair') { paired = true; return ok({ paired: true }); }
    if (body.action === 'status') return paired ? ok(config) : { data: null, error: { context: new Response(JSON.stringify({ code: 'DEVICE_AUTH_REQUIRED' }), { status: 401 }) } };
    return ok({});
  });
  render(<MemoryRouter initialEntries={['/terminal']}><Terminal/></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText('Código de vinculação'), { target: { value: 'abc' } });
  fireEvent.click(screen.getByRole('button', { name: 'Vincular aparelho' }));
  expect(await screen.findByRole('button', { name: 'Bater o ponto' })).toBeInTheDocument();
  expect(mocks.invoke.mock.calls.find(call => call[1].body.action === 'pair')?.[1].body.slug).toBe('seasaembalagens');
});

it('não aceita um dispositivo cuja organização tem outro identificador e outro domínio', async () => {
  mocks.invoke.mockResolvedValue(ok({ ...config, organizationSlug: 'outra', organizationDomainSlug: 'outra' }));
  render(<MemoryRouter initialEntries={['/terminal']}><Terminal/></MemoryRouter>);
  expect(await screen.findByText('Endereço indisponível')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Bater o ponto' })).not.toBeInTheDocument();
});

it('avisa quando a empresa não foi encontrada e não oferece o formulário de vínculo', async () => {
  mocks.notFound = true;
  mocks.invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ code: 'DEVICE_AUTH_REQUIRED' }), { status: 401 }) } });
  render(<MemoryRouter initialEntries={['/terminal']}><Terminal/></MemoryRouter>);
  expect(await screen.findByText('Empresa não encontrada ou indisponível')).toBeInTheDocument();
  expect(screen.queryByLabelText('Código de vinculação')).not.toBeInTheDocument();
  expect(mocks.invoke.mock.calls.some(call => call[1].body.action === 'pair')).toBe(false);
});

it('identifica a empresa confirmada antes do vínculo', async () => {
  mocks.branding = { name: 'Seasa Embalagens' };
  mocks.invoke.mockResolvedValue({ data: null, error: { context: new Response(JSON.stringify({ code: 'DEVICE_AUTH_REQUIRED' }), { status: 401 }) } });
  render(<MemoryRouter initialEntries={['/terminal']}><Terminal/></MemoryRouter>);
  expect(await screen.findByLabelText('Código de vinculação')).toBeInTheDocument();
  expect(screen.getByText('Seasa Embalagens')).toBeInTheDocument();
});
