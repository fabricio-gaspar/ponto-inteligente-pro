import { describe, expect, it } from 'vitest';
import { resolvePontoHost } from '@/services/tenantHostname';

describe('resolvePontoHost', () => {
  it('identifies master, tenant and legacy hosts', () => {
    expect(resolvePontoHost('wfponto.com.br')).toEqual({ kind: 'master' });
    expect(resolvePontoHost('Seacaembalagens.wfponto.com.br')).toEqual({ kind: 'organization', slug: 'seacaembalagens' });
    expect(resolvePontoHost('ponto.wfdigital.com.br')).toEqual({ kind: 'legacy' });
  });

  it('rejects reserved, nested and unrelated hosts', () => {
    for (const host of ['www.wfponto.com.br', 'a.b.wfponto.com.br', 'wfponto.com.br.example.org', '-bad.wfponto.com.br']) {
      expect(resolvePontoHost(host)).toEqual({ kind: 'unknown' });
    }
  });
});
