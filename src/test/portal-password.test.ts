import { describe, expect, it } from 'vitest';
import { portalPasswordFitsBcrypt } from '../../supabase/functions/_shared/portal-password';

describe('limite de senha bcrypt do portal', () => {
  it('aceita até 72 bytes e rejeita senhas truncadas', () => {
    expect(portalPasswordFitsBcrypt('a'.repeat(72))).toBe(true);
    expect(portalPasswordFitsBcrypt('a'.repeat(73))).toBe(false);
  });

  it('conta bytes UTF-8 em vez de caracteres', () => {
    expect(portalPasswordFitsBcrypt('á'.repeat(36))).toBe(true);
    expect(portalPasswordFitsBcrypt('á'.repeat(37))).toBe(false);
  });
});
