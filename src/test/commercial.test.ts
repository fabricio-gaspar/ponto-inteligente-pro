import { describe, expect, it } from 'vitest';
import { getCommercialPlanState, isFeatureEnabled } from '@/lib/commercial';
import { paidFeatureAllowed } from '../../supabase/functions/_shared/commercial-policy';
import {
  biometricTermVersionMatches,
  employeeMayConfirm,
  invitationIsConfirmed,
  portalLevelAllowed,
  portalSessionAllows,
  shouldClearPortalSession,
} from '../../supabase/functions/_shared/employee-confirmation';

const features = ['biometria', 'kiosk', 'portal', 'exportacao'] as const;

describe('acesso comercial liberado pelo proprietário', () => {
  it('exibe o limite vigente informado pelo servidor, não um limite fixo por plano', () => {
    expect(getCommercialPlanState({ plan: 'enterprise', status: 'active', employee_limit: 75 }).employeesLimit).toBe(75);
  });

  for (const feature of features) {
    it(`mantém ${feature} habilitado no trial`, () => {
      expect(paidFeatureAllowed({ plan: 'trial', status: 'trialing' }, feature)).toBe(true);
      const state = getCommercialPlanState({ plan: 'trial', status: 'trialing' });
      expect(isFeatureEnabled(state, feature)).toBe(true);
    });

    it(`mantém ${feature} habilitado sem assinatura ativa`, () => {
      expect(paidFeatureAllowed(null, feature)).toBe(true);
      expect(paidFeatureAllowed({ plan: 'enterprise', status: 'cancelled' }, feature)).toBe(true);
      expect(paidFeatureAllowed(
        { plan: 'enterprise', status: 'active', current_period_ends_at: '2020-01-01' },
        feature,
      )).toBe(true);
    });
  }

  it('habilita todo o conjunto também no plano Pro', () => {
    expect(getCommercialPlanState({ plan: 'pro', status: 'active' }).enabledFeatures)
      .toEqual([...features]);
  });
});

describe('confirmações pessoais e convites permanecem protegidos', () => {
  it('restringe a sessão breve do quiosque às ações de consentimento', () => {
    for (const action of ['logout', 'alterar-senha', 'consentimento', 'consentir-biometria']) expect(portalSessionAllows('kiosk_biometric', action)).toBe(true);
    for (const action of ['dados', 'baixar-documento', 'cartao-ponto', 'assinar', 'revogar-biometria']) expect(portalSessionAllows('kiosk_biometric', action)).toBe(false);
    expect(portalSessionAllows('portal', 'dados')).toBe(true);
    expect(portalSessionAllows(undefined, 'dados')).toBe(false);
  });
  it('aceita a versão vigente ou omitida e rejeita versões antigas', () => {
    expect(biometricTermVersionMatches(undefined)).toBe(true);
    expect(biometricTermVersionMatches('2.0')).toBe(true);
    expect(biometricTermVersionMatches('1.0')).toBe(false);
    expect(biometricTermVersionMatches('')).toBe(false);
  });

  it('exige aceite explícito e senha válida do funcionário', () => {
    expect(employeeMayConfirm(true, true)).toBe(true);
    expect(employeeMayConfirm(false, true)).toBe(false);
    expect(employeeMayConfirm(true, false)).toBe(false);
    expect(employeeMayConfirm('true', true)).toBe(false);
  });

  it('mantém o nível Nenhum sem acesso ao portal', () => {
    expect(portalLevelAllowed('Nenhum')).toBe(false);
    expect(portalLevelAllowed('Leitura')).toBe(true);
    expect(portalLevelAllowed('Completo')).toBe(true);
  });

  it('exige confirmação literal para convites', () => {
    expect(invitationIsConfirmed(true)).toBe(true);
    expect(invitationIsConfirmed(undefined)).toBe(false);
    expect(invitationIsConfirmed('true')).toBe(false);
  });

  it('não revoga a sessão por senha de assinatura incorreta', () => {
    expect(shouldClearPortalSession(401, 'REQUEST_ERROR', 'assinar')).toBe(false);
    expect(shouldClearPortalSession(401, 'INVALID_PORTAL_SESSION', 'documentos')).toBe(true);
    expect(shouldClearPortalSession(403, 'PLAN_REQUIRED', 'consentir-biometria')).toBe(false);
  });
});
