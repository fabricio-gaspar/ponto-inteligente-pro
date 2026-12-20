import { describe, expect, it } from 'vitest';
import { domainLanding, masterRedirectUrl } from '@/services/domainRouting';

describe('entrada dos domínios públicos', () => {
  it('encaminha cada endereço para seu ambiente', () => {
    expect(domainLanding('wfponto.com.br')).toBeNull();
    expect(domainLanding('master.wfponto.com.br')).toBe('/master');
    expect(domainLanding('seasaembalagens.wfponto.com.br')).toBe('/empresa/seasaembalagens');
    expect(domainLanding('seasaembalagens-quiosque.wfponto.com.br')).toBe('/terminal');
  });
  it('mantém caminhos antigos do master apontando ao domínio oficial', () => {
    expect(masterRedirectUrl('wfponto.com.br','/master/clientes','?aba=ativas')).toBe('https://master.wfponto.com.br/#/master/clientes?aba=ativas');
    expect(masterRedirectUrl('seasaembalagens.wfponto.com.br','/master')).toBe('https://master.wfponto.com.br/#/master');
    expect(masterRedirectUrl('master.wfponto.com.br','/master')).toBeNull();
    expect(masterRedirectUrl('localhost','/master')).toBeNull();
  });
});
