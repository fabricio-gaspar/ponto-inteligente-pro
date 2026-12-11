import { describe, expect, it } from 'vitest';
import { getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled } from '@/lib/commercial';

describe('commercial feature gating', () => {
  it('exibe o limite vigente informado pelo servidor, não um limite fixo por plano', () => {
    expect(getCommercialPlanState({ plan: 'enterprise', status: 'active', employee_limit: 75 }).employeesLimit).toBe(75);
  });
  it('bloqueia recursos avançados no plano trial', () => {
    const state = getCommercialPlanState({ plan: 'trial' });

    expect(isFeatureEnabled(state, 'biometria')).toBe(false);
    expect(isFeatureEnabled(state, 'portal')).toBe(false);
    expect(getFeatureAccessMessage('biometria')).toContain('Enterprise');
  });

  it('libera recursos premium no plano enterprise', () => {
    const state = getCommercialPlanState({ plan: 'enterprise', status: 'active' });

    expect(isFeatureEnabled(state, 'biometria')).toBe(true);
    expect(isFeatureEnabled(state, 'kiosk')).toBe(true);
    expect(isFeatureEnabled(state, 'portal')).toBe(true);
  });
});

import { paidFeatureAllowed } from '../../supabase/functions/_shared/commercial-policy';
import { employeeMayConfirm, portalLevelAllowed } from '../../supabase/functions/_shared/employee-confirmation';
describe('owner-approved restrictions', () => {
  for (const feature of ['biometria','kiosk','portal','exportacao'] as const) {
    it(`trial cannot use ${feature} or override its plan`, () => {
      expect(paidFeatureAllowed({ plan: 'trial', status: 'trialing' }, feature)).toBe(false);
      expect(getCommercialPlanState({ plan: 'trial', status: 'trialing', repConfig: { plan: 'enterprise' } }).enabledFeatures).not.toContain(feature);
    });
  }
  it('inactive and expired paid subscriptions are denied', () => {
    expect(paidFeatureAllowed({ plan: 'enterprise', status: 'cancelled' }, 'portal')).toBe(false);
    expect(paidFeatureAllowed({ plan: 'enterprise', status: 'active', current_period_ends_at: '2020-01-01' }, 'portal')).toBe(false);
  });
  it('Pro has portal and exports, not biometric or kiosk', () => {
    const sub = { plan: 'pro', status: 'active' };
    expect(paidFeatureAllowed(sub, 'portal')).toBe(true); expect(paidFeatureAllowed(sub, 'exportacao')).toBe(true);
    expect(paidFeatureAllowed(sub, 'biometria')).toBe(false); expect(paidFeatureAllowed(sub, 'kiosk')).toBe(false);
  });
  it('personal confirmation requires both explicit acceptance and a valid password', () => {
    expect(employeeMayConfirm(true, true)).toBe(true); expect(employeeMayConfirm(false, true)).toBe(false);
    expect(employeeMayConfirm(true, false)).toBe(false); expect(employeeMayConfirm('true', true)).toBe(false);
  });
  it('revoked portal access cannot be reused with different capitalization', () => {
    expect(portalLevelAllowed('Nenhum')).toBe(false); expect(portalLevelAllowed('Leitura')).toBe(true); expect(portalLevelAllowed('Completo')).toBe(true);
  });
});

import { invitationIsConfirmed, shouldClearPortalSession } from '../../supabase/functions/_shared/employee-confirmation';
it('invitations require a literal explicit confirmation', () => {
 expect(invitationIsConfirmed(true)).toBe(true); expect(invitationIsConfirmed(undefined)).toBe(false); expect(invitationIsConfirmed('true')).toBe(false);
});
it('wrong signature password does not revoke the employee session', () => {
 expect(shouldClearPortalSession(401, 'REQUEST_ERROR', 'assinar')).toBe(false);
 expect(shouldClearPortalSession(401, 'INVALID_PORTAL_SESSION', 'documentos')).toBe(true);
 expect(shouldClearPortalSession(403, 'PLAN_REQUIRED', 'consentir-biometria')).toBe(false);
});
