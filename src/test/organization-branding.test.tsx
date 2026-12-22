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

  it('distingue endereço inexistente ou indisponível de falha temporária do serviço', async () => {
    api.invoke.mockResolvedValueOnce({ data: null, error: { context: new Response(null, { status: 404 }) } });
    const missing = renderHook(() => useTenantBranding('endereco-inexistente'));
    await waitFor(() => expect(missing.result.current.unavailable).toBe(true));
    expect(missing.result.current.notFound).toBe(true);

    api.invoke.mockResolvedValueOnce({ data: null, error: { context: new Response(null, { status: 503 }) } });
    const unavailable = renderHook(() => useTenantBranding('seasa'));
    await waitFor(() => expect(unavailable.result.current.unavailable).toBe(true));
    expect(unavailable.result.current.notFound).toBe(false);

    api.invoke.mockRejectedValueOnce(new Error('falha de rede'));
    const disconnected = renderHook(() => useTenantBranding('outra-empresa'));
    await waitFor(() => expect(disconnected.result.current.unavailable).toBe(true));
    expect(disconnected.result.current.notFound).toBe(false);
  });

  it('não mantém o erro de endereço ao trocar de empresa', async () => {
    let finishSecond: (result: unknown) => void = () => {};
    api.invoke.mockResolvedValueOnce({ data: null, error: { context: new Response(null, { status: 404 }) } })
      .mockImplementationOnce(() => new Promise(resolve => { finishSecond = resolve; }));
    const hook = renderHook(({ slug }) => useTenantBranding(slug), { initialProps: { slug: 'incorreto' } });
    await waitFor(() => expect(hook.result.current.notFound).toBe(true));
    hook.rerender({ slug: 'seasa' });
    expect(hook.result.current.notFound).toBe(false);
    expect(hook.result.current.pending).toBe(true);
    finishSecond({ data: { name: 'Seasa Embalagens', slug: 'seasa', domainSlug: 'seasa', logo: null }, error: null });
    await waitFor(() => expect(hook.result.current.branding?.name).toBe('Seasa Embalagens'));
  });
});
