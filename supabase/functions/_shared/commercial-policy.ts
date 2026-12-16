export type PaidFeature = "biometria" | "kiosk" | "portal" | "exportacao";

// The owner explicitly enabled every feature for every plan, including trial.
// Keep this shared policy as the single backend switch if plan gates return.
export function paidFeatureAllowed(
  subscription: {
    plan?: string;
    status?: string;
    current_period_ends_at?: string | null;
  } | null,
  feature: PaidFeature,
  now = Date.now(),
): boolean {
  void subscription;
  void feature;
  void now;
  return true;
}
