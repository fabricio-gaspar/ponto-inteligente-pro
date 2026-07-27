export type CommercialPlan = 'trial' | 'pro' | 'enterprise';
export type CommercialFeature = 'biometria' | 'gemini' | 'kiosk' | 'portal' | 'exportacao';

export interface CommercialPlanState {
  plan: CommercialPlan;
  employeesLimit: number;
  enabledFeatures: CommercialFeature[];
  isTrial: boolean;
  isEnterprise: boolean;
}

export interface CommercialContextInput {
  plan?: CommercialPlan | null;
  employeesCount?: number | null;
  repConfig?: Record<string, unknown> | null;
}

export function getCommercialPlanState(input: CommercialContextInput = {}): CommercialPlanState {
  const plan = (input.plan || 'trial') as CommercialPlan;
  const employeesCount = input.employeesCount ?? 0;
  const repConfig = (input.repConfig || {}) as Record<string, unknown>;

  const featureMap: Record<CommercialPlan, CommercialFeature[]> = {
    trial: [],
    pro: ['portal', 'exportacao'],
    enterprise: ['biometria', 'gemini', 'kiosk', 'portal', 'exportacao'],
  };

  const forcedPlan = typeof repConfig.plan === 'string' ? (repConfig.plan as CommercialPlan) : null;
  const resolvedPlan = forcedPlan || plan;

  const employeesLimit = resolvedPlan === 'enterprise' ? 1000 : resolvedPlan === 'pro' ? 250 : 50;
  const enabledFeatures = featureMap[resolvedPlan] || [];

  return {
    plan: resolvedPlan,
    employeesLimit,
    enabledFeatures,
    isTrial: resolvedPlan === 'trial',
    isEnterprise: resolvedPlan === 'enterprise',
  };
}

export function isFeatureEnabled(state: CommercialPlanState, feature: CommercialFeature): boolean {
  return state.enabledFeatures.includes(feature);
}

export function getFeatureAccessMessage(feature: CommercialFeature): string {
  const descriptions: Record<CommercialFeature, string> = {
    biometria: 'Este recurso exige o plano Enterprise.',
    gemini: 'Este recurso exige o plano Enterprise. Para desbloquear, faça upgrade para Pro ou Enterprise.',
    kiosk: 'Este recurso exige o plano Enterprise.',
    portal: 'Este recurso exige o plano Pro ou Enterprise.',
    exportacao: 'Este recurso exige o plano Pro ou Enterprise.',
  };

  return descriptions[feature] || 'Recurso indisponível para o plano atual.';
}

export function getPlanLabel(plan: CommercialPlan): string {
  const labels: Record<CommercialPlan, string> = {
    trial: 'Trial',
    pro: 'Pro',
    enterprise: 'Enterprise',
  };

  return labels[plan];
}
