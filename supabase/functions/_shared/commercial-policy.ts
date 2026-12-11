export type PaidFeature = 'biometria' | 'kiosk' | 'portal' | 'exportacao';
export function paidFeatureAllowed(subscription: { plan?: string; status?: string; current_period_ends_at?: string | null } | null, feature: PaidFeature, now = Date.now()): boolean {
  if (!subscription || subscription.status !== 'active') return false;
  if (subscription.current_period_ends_at && !(Date.parse(subscription.current_period_ends_at) > now)) return false;
  return subscription.plan === 'enterprise' || (subscription.plan === 'pro' && ['portal', 'exportacao'].includes(feature));
}
