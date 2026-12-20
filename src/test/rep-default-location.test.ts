import { describe, expect, it } from 'vitest';
import { normalizedConfig } from '@/pages/config/RepConfig';

describe('configuração de localização do estabelecimento', () => {
  it('mantém a localização desativada quando o servidor não a exige', () => {
    expect(normalizedConfig({}).exigirLocalizacao).toBe(false);
  });
  it('preserva a escolha explícita do administrador', () => {
    expect(normalizedConfig({ exigirLocalizacao: true }).exigirLocalizacao).toBe(true);
    expect(normalizedConfig({ exigirLocalizacao: false }).exigirLocalizacao).toBe(false);
  });
});
