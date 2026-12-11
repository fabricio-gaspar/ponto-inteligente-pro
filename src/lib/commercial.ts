import { paidFeatureAllowed } from '../../supabase/functions/_shared/commercial-policy';

export type CommercialPlan = 'trial' | 'pro' | 'enterprise';
export type CommercialFeature = 'biometria' | 'kiosk' | 'portal' | 'exportacao';

export interface CommercialPlanState {
  plan: CommercialPlan;
  employeesLimit: number;
  enabledFeatures: CommercialFeature[];
  isTrial: boolean;
  isEnterprise: boolean;
}

export interface CommercialContextInput {
  plan?: CommercialPlan | null;
  status?: string;
  current_period_ends_at?: string | null;
  employeesCount?: number | null;
  employee_limit?: number | null;
  repConfig?: Record<string, unknown> | null;
}

export function getCommercialPlanState(input: CommercialContextInput = {}): CommercialPlanState {
  const plan = (input.plan || 'trial') as CommercialPlan;
  const resolvedPlan = plan;
  const featureMap: Record<CommercialPlan, CommercialFeature[]> = {
    trial: [], pro: ['portal', 'exportacao'], enterprise: ['biometria', 'kiosk', 'portal', 'exportacao'],
  };
  const defaultLimit = resolvedPlan === 'enterprise' ? 1000 : resolvedPlan === 'pro' ? 250 : 50;
  const employeesLimit = Number.isSafeInteger(input.employee_limit) && input.employee_limit > 0
    ? input.employee_limit : defaultLimit;
  const enabledFeatures = (featureMap[resolvedPlan] || []).filter(feature => paidFeatureAllowed({ plan, status: input.status, current_period_ends_at: input.current_period_ends_at }, feature));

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
