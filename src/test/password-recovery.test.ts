import { describe, expect, it } from 'vitest';
import { isRecoveryCallback, recoveryDestination, recoveryRedirect } from '@/services/passwordRecovery';

describe('password recovery', () => {
  it('keeps the callback outside the hash router for each origin', () => {
    expect(recoveryRedirect('https://wfponto.com.br')).toBe('https://wfponto.com.br/auth-recovery');
    expect(recoveryRedirect('https://seasaembalagens.wfponto.com.br')).toBe('https://seasaembalagens.wfponto.com.br/auth-recovery');
    expect(recoveryRedirect('https://ponto.wfdigital.com.br')).toBe('https://ponto.wfdigital.com.br/auth-recovery');
  });
  it('accepts only a recovery callback with both session fields', () => {
    expect(isRecoveryCallback('https://wfponto.com.br/auth-recovery#access_token=test&refresh_token=test&type=recovery')).toBe(true);
    expect(isRecoveryCallback('https://wfponto.com.br/auth-recovery#access_token=test&refresh_token=test&type=signup')).toBe(false);
    expect(isRecoveryCallback('https://wfponto.com.br/auth-recovery#error=access_denied&error_description=expired')).toBe(false);
    expect(isRecoveryCallback('https://wfponto.com.br/auth-recovery')).toBe(false);
  });
  it('routes successful and invalid callbacks separately', () => {
    expect(recoveryDestination(true)).toBe('/#/auth/reset-password');
    expect(recoveryDestination(false)).toBe('/#/auth?recuperacao=expirada');
  });
});
