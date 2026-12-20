import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTenantBranding } from '@/hooks/useTenantBranding';
import { companyDisplayName } from '@/services/displayBrand';

const api = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: api.invoke } } }));
afterEach(() => { cleanup(); api.invoke.mockReset(); });

describe('identificação das empresas', () => {
  it('prefere o nome comercial e mantém nomes personalizados do navegador', () => {
    expect(companyDisplayName('PontoWeb Pro', 'Seasa Embalagens', 'CEASA EMBALAGENS LTDA - ME')).toBe('Seasa Embalagens');
    expect(companyDisplayName('WF Ponto', null, 'Empresa de Testes')).toBe('Empresa de Testes');
    expect(companyDisplayName('Nome personalizado', 'Marca', 'Razão social')).toBe('Nome personalizado');
    expect(companyDisplayName('', '', '')).toBe('WF Ponto');
  });

  it('não mostra o nome anterior enquanto troca de empresa', async () => {
    let finishSecond: (result: unknown) => void = () => {};
    api.invoke.mockImplementation((_name: string, { body }: { body: { slug: string } }) => body.slug === 'seasa'
      ? Promise.resolve({ data: { name: 'Seasa Embalagens', slug: 'seasa', domainSlug: 'seasa', logo: null }, error: null })
      : new Promise(resolve => { finishSecond = resolve; }));
    const hook = renderHook(({ slug }) => useTenantBranding(slug), { initialProps: { slug: 'seasa' } });
    await waitFor(() => expect(hook.result.current.branding?.name).toBe('Seasa Embalagens'));
    hook.rerender({ slug: 'empresa-teste' });
    expect(hook.result.current.branding).toBeNull();
    expect(hook.result.current.pending).toBe(true);
    finishSecond({ data: { name: 'Empresa de Testes', slug: 'empresa-teste', domainSlug: 'empresa-teste', logo: null }, error: null });
    await waitFor(() => expect(hook.result.current.branding?.name).toBe('Empresa de Testes'));
  });

  it('rejeita resposta de empresa diferente', async () => {
    api.invoke.mockResolvedValue({ data: { name: 'Outra empresa', slug: 'outra', domainSlug: 'outra' }, error: null });
    const hook = renderHook(() => useTenantBranding('seasa'));
    await waitFor(() => expect(hook.result.current.unavailable).toBe(true));
    expect(hook.result.current.branding).toBeNull();
  });
});
