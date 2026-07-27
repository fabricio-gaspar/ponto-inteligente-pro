import { describe, expect, it } from 'vitest';
import { getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled } from '@/lib/commercial';

describe('commercial feature gating', () => {
  it('bloqueia recursos avançados no plano trial', () => {
    const state = getCommercialPlanState({ plan: 'trial' });

    expect(isFeatureEnabled(state, 'biometria')).toBe(false);
    expect(isFeatureEnabled(state, 'gemini')).toBe(false);
    expect(isFeatureEnabled(state, 'portal')).toBe(false);
    expect(getFeatureAccessMessage('gemini')).toContain('Pro');
  });

  it('libera recursos premium no plano enterprise', () => {
    const state = getCommercialPlanState({ plan: 'enterprise' });

    expect(isFeatureEnabled(state, 'biometria')).toBe(true);
    expect(isFeatureEnabled(state, 'gemini')).toBe(true);
    expect(isFeatureEnabled(state, 'kiosk')).toBe(true);
    expect(isFeatureEnabled(state, 'portal')).toBe(true);
  });
});
