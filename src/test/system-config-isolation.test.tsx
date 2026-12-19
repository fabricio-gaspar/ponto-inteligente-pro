import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useSystemConfig } from '@/hooks/useSystemConfig';

const state = vi.hoisted(() => ({ organization: 'a' as string | null }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: state.organization }) }));
afterEach(() => { cleanup(); localStorage.clear(); state.organization = 'a'; });

it('isola a identificação local por organização, sem importar a configuração antiga compartilhada', () => {
  localStorage.setItem('pontowebpro_geral_config', JSON.stringify({ systemTitle: 'Empresa antiga' }));
  localStorage.setItem('pontowebpro_logo', 'logo-antiga');
  const first = renderHook(() => useSystemConfig());
  const second = renderHook(() => useSystemConfig());
  expect(first.result.current.config.systemTitle).toBe('PontoWeb Pro');
  expect(first.result.current.config.logo).toBeNull();
  act(() => first.result.current.updateConfig({ systemTitle: 'Empresa A', logo: 'logo-a' }));
  expect(second.result.current.config.systemTitle).toBe('Empresa A');
  state.organization = 'b';
  first.rerender(); second.rerender();
  expect(first.result.current.config.systemTitle).toBe('PontoWeb Pro');
  expect(first.result.current.config.logo).toBeNull();
  act(() => first.result.current.updateConfig({ systemTitle: 'Empresa B' }));
  state.organization = 'a';
  first.rerender();
  expect(first.result.current.config.systemTitle).toBe('Empresa A');
  expect(first.result.current.config.logo).toBe('logo-a');
});

it('não permite salvar sem organização ativa', () => {
  state.organization = null;
  const hook = renderHook(() => useSystemConfig());
  expect(() => hook.result.current.updateConfig({ systemTitle: 'Sem empresa' })).toThrow('Selecione uma organização');
});
