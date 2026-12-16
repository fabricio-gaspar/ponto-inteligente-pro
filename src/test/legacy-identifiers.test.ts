import { describe, expect, it } from 'vitest';
import { z } from 'zod';
describe('identificadores PostgreSQL existentes', () => {
  it('aceita organização legada sem versão RFC e mantém GUID válido', () => {
    expect(z.guid().safeParse('a0000000-0000-0000-0000-000000000001').success).toBe(true);
    expect(z.guid().safeParse('aad1ee68-2e81-432f-a251-e40e1941801d').success).toBe(true);
  });
  it('rejeita identificador truncado ou texto arbitrário', () => {
    expect(z.guid().safeParse('a0000000').success).toBe(false);
    expect(z.guid().safeParse('not-an-id').success).toBe(false);
  });
});
