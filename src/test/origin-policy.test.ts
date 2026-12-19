import { describe, expect, it } from 'vitest';
import { allowedOrigin, configuredOrigins } from '../../supabase/functions/_shared/origin-policy';

describe('origens explícitas da API', () => {
  const origins = configuredOrigins('https://ponto.wfdigital.com.br, http://localhost:5173, https://evil.test/path, *');
  it('aceita apenas origens configuradas e requisições sem Origin', () => {
    expect(allowedOrigin('https://ponto.wfdigital.com.br', origins)).toBe(true);
    expect(allowedOrigin('http://localhost:5173', origins)).toBe(true);
    expect(allowedOrigin(null, origins)).toBe(true);
    expect(allowedOrigin('https://outro.lovable.app', origins)).toBe(false);
    expect(allowedOrigin('http://localhost:3000', origins)).toBe(false);
    expect(allowedOrigin('null', origins)).toBe(false);
  });
  it('rejeita curingas, caminhos e HTTP público', () => {
    expect(configuredOrigins('*,https://example.com/path,http://example.com')).toEqual([]);
  });
});
