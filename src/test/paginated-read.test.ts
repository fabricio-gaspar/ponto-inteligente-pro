import { describe, expect, it, vi } from 'vitest';
import { readAllPages } from '@/services/paginatedRead';

describe('exportação sem truncamento silencioso', () => {
  it('lê páginas adicionais e preserva todas as linhas em ordem', async () => {
    const rows = Array.from({ length: 1001 }, (_, id) => ({ id }));
    const fetch = vi.fn(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
    expect(await readAllPages(fetch)).toEqual(rows);
    expect(fetch.mock.calls).toEqual([[0, 499], [500, 999], [1000, 1499]]);
  });
  it('não declara sucesso quando a segunda página falha', async () => {
    const error = new Error('Sem acesso');
    const fetch = vi.fn(async (from) => from === 0 ? { data: [1, 2], error: null } : { data: null, error });
    await expect(readAllPages(fetch, 2)).rejects.toThrow('Sem acesso');
  });
});