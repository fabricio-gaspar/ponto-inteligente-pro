import { describe, expect, it } from 'vitest';
import { resolvePontoHost, terminalApiUrl } from '@/services/tenantHostname';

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

it('uses the kiosk origin for device cookies on each WF Ponto domain', () => {
  expect(terminalApiUrl('wf-teste.wfponto.com.br', 'https://wf-teste.wfponto.com.br', 'https://wfponto.com.br'))
    .toBe('https://wf-teste.wfponto.com.br');
  expect(terminalApiUrl('wfponto.com.br', 'https://wfponto.com.br', 'https://wfponto.com.br'))
    .toBe('https://wfponto.com.br');
  expect(terminalApiUrl('localhost', 'http://localhost:5173', 'https://wfponto.com.br'))
    .toBe('https://wfponto.com.br');
});
