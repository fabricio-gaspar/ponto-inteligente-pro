import { describe, expect, it } from 'vitest';
import { numericPairingCode } from '../../supabase/functions/_shared/kiosk-pairing';

describe('código numérico de vinculação', () => {
  it('gera oito dígitos e preserva zeros à esquerda', () => {
    const code = numericPairingCode((bytes) => {
      bytes.set([250, 251, 252, 253, 254, 255, 0, 1, 2, 3, 4, 5, 6, 7]);
      return bytes;
    });
    expect(code).toBe('01234567');
  });

  it('produz somente oito números com a fonte de aleatoriedade padrão', () => {
    expect(numericPairingCode()).toMatch(/^\d{8}$/);
  });
});
