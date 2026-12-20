// @vitest-environment-options {"url":"https://master.wfponto.com.br/"}
import { describe, expect, it } from 'vitest';
import { kioskNavigationTarget, suggestTenantSlug, tenantUrl } from '@/services/tenantLinks';

describe('links publicados por cliente', () => {
  it('separa o painel do quiosque, sem incluir credenciais', () => {
    expect(tenantUrl('seasaembalagens','gestao')).toBe('https://seasaembalagens.wfponto.com.br/');
    expect(tenantUrl('seasaembalagens','quiosque')).toBe('https://seasaembalagens-quiosque.wfponto.com.br/');
  });
  it('sugere um endereço válido com até 54 caracteres', () => {
    expect(suggestTenantSlug('Seasa Embalagens')).toBe('seasa-embalagens');
    expect(suggestTenantSlug('Empresa ' + 'a'.repeat(60))).toHaveLength(54);
    expect(suggestTenantSlug('a'.repeat(53) + ' teste')).toBe('a'.repeat(53));
  });
  it('mantém caminhos existentes quando a origem legada é solicitada', () => {
    expect(tenantUrl('ceasa-embalagens','quiosque','https://ponto.wfdigital.com.br')).toBe('https://ponto.wfdigital.com.br/#/quiosque/ceasa-embalagens');
  });
  it('usa o nome público nos atalhos e mantém um retorno seguro quando não há domínio válido', () => {
    expect(kioskNavigationTarget('ceasa-embalagens', 'seasaembalagens')).toBe('https://seasaembalagens-quiosque.wfponto.com.br/');
    expect(kioskNavigationTarget('wf-teste')).toBe('https://wf-teste-quiosque.wfponto.com.br/');
    expect(kioskNavigationTarget(null)).toBe('/terminal');
    expect(kioskNavigationTarget('master')).toBe('/terminal');
  });
});
