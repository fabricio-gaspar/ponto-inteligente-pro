import { serviceClient } from "./access.ts";
import { HttpError } from "./http.ts";
import { type PaidFeature, paidFeatureAllowed } from "./commercial-policy.ts";
export async function requirePaidFeature(
  organizationId: string,
  feature: PaidFeature,
) {
  const { data, error } = await serviceClient().from(
    "organization_subscriptions",
  )
    .select("plan, status, current_period_ends_at").eq(
      "organization_id",
      organizationId,
    ).maybeSingle();
  if (error || !paidFeatureAllowed(data, feature)) {
    throw new HttpError(
      403,
      "Recurso indisponível: exige assinatura paga ativa no plano correspondente.",
      "PLAN_REQUIRED",
    );
  }
}
