import { describe, expect, it } from 'vitest';
import { isBiometricConsentCurrent } from '@/services/biometricConsentStatus';

describe('situação do aceite biométrico', () => {
  it('exige aceite com data válida', () => {
    expect(isBiometricConsentCurrent(null)).toBe(false);
    expect(isBiometricConsentCurrent('inválida')).toBe(false);
    expect(isBiometricConsentCurrent('2026-01-01T00:00:00Z')).toBe(true);
  });
  it('desconsidera o aceite quando houve revogação posterior ou simultânea', () => {
    const accepted = '2026-01-01T00:00:00Z';
    expect(isBiometricConsentCurrent(accepted, accepted)).toBe(false);
    expect(isBiometricConsentCurrent(accepted, '2026-01-02T00:00:00Z')).toBe(false);
    expect(isBiometricConsentCurrent(accepted, 'inválida')).toBe(false);
    expect(isBiometricConsentCurrent(accepted, '2025-12-31T23:59:59Z')).toBe(true);
  });
});
