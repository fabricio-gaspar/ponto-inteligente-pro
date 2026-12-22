import { describe, expect, it } from 'vitest';
import { browserApiUrl, configuredAuthStorageKey, resolvePontoHost, terminalApiUrl, validPublicTenantSlug } from '@/services/tenantHostname';

describe('endereços públicos WF Ponto', () => {
  it('distingue site, master, painel e quiosque', () => {
    expect(resolvePontoHost('wfponto.com.br')).toEqual({ kind: 'site' });
    expect(resolvePontoHost('www.wfponto.com.br')).toEqual({ kind: 'site' });
    expect(resolvePontoHost('MASTER.wfponto.com.br')).toEqual({ kind: 'master' });
    expect(resolvePontoHost('Seasaembalagens.wfponto.com.br')).toEqual({ kind: 'organization', slug: 'seasaembalagens' });
    expect(resolvePontoHost('seasaembalagens-quiosque.wfponto.com.br')).toEqual({ kind: 'kiosk', slug: 'seasaembalagens' });
    expect(resolvePontoHost('ponto.wfdigital.com.br')).toEqual({ kind: 'legacy' });
  });
  it('reserva nomes e impede colisões e subdomínios aninhados', () => {
    for (const host of ['api.wfponto.com.br', 'master-quiosque.wfponto.com.br', 'a-quiosque-quiosque.wfponto.com.br', 'a.b.wfponto.com.br', 'wfponto.com.br.example.org', '-bad.wfponto.com.br']) {
      expect(resolvePontoHost(host)).toEqual({ kind: 'unknown' });
    }
    expect(validPublicTenantSlug('master')).toBe(false);
    expect(validPublicTenantSlug('cliente-quiosque')).toBe(false);
    expect(validPublicTenantSlug('a'.repeat(54))).toBe(true);
    expect(validPublicTenantSlug('a'.repeat(55))).toBe(false);
    expect(resolvePontoHost(`${'a'.repeat(55)}.wfponto.com.br`)).toEqual({kind:'organization',slug:'a'.repeat(55)});
    expect(resolvePontoHost(`${'a'.repeat(55)}-quiosque.wfponto.com.br`)).toEqual({kind:'unknown'});
  });
});

it('mantém a API na própria origem do dispositivo e preserva o domínio antigo', () => {
  expect(terminalApiUrl('wf-teste-quiosque.wfponto.com.br', 'https://wf-teste-quiosque.wfponto.com.br', 'https://wfponto.com.br')).toBe('https://wf-teste-quiosque.wfponto.com.br');
  expect(terminalApiUrl('wf-teste.wfponto.com.br', 'https://wf-teste.wfponto.com.br', 'https://wfponto.com.br')).toBe('https://wf-teste.wfponto.com.br');
  expect(terminalApiUrl('wfponto.com.br', 'https://wfponto.com.br', 'https://wfponto.com.br')).toBe('https://wfponto.com.br');
  expect(terminalApiUrl('localhost', 'http://localhost:5173', 'https://wfponto.com.br')).toBe('https://wfponto.com.br');
});

it('preserva a chave das sessões existentes ao usar a origem do painel', () => {
  expect(configuredAuthStorageKey('https://ponto.wfdigital.com.br')).toBe('sb-ponto-auth-token');
  expect(configuredAuthStorageKey('https://example.supabase.co')).toBe('sb-example-auth-token');
  expect(browserApiUrl('https://ponto.wfdigital.com.br')).toBe('https://ponto.wfdigital.com.br');
});
