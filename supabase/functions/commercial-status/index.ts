import { paidFeatureAllowed } from "../_shared/commercial-policy.ts";
import { authorizeUser, serviceClient } from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  try {
    requirePost(req);
    const body = await req.json() as { organizationId?: string };
    if (!body.organizationId) {
      throw new HttpError(400, "Organização obrigatória.");
    }
    await authorizeUser(req, body.organizationId);
    const supabase = serviceClient();
    const [{ data: subscription, error }, { count }] = await Promise.all([
      supabase.from("organization_subscriptions")
        .select(
          "plan, status, employee_limit, features, trial_ends_at, current_period_ends_at",
        )
        .eq("organization_id", body.organizationId)
        .single(),
      supabase.from("employees")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", body.organizationId)
        .eq("ativo", true),
    ]);
    if (error || !subscription) {
      throw new HttpError(404, "Assinatura comercial não encontrada.");
    }
    return json(req, {
      ...subscription,
      employeesCount: count || 0,
      limitReached: (count || 0) >= subscription.employee_limit,
      features: {
        biometria: paidFeatureAllowed(subscription, 'biometria'),
        kiosk: paidFeatureAllowed(subscription, 'kiosk'),
        portal: paidFeatureAllowed(subscription, 'portal'),
        exportacao: paidFeatureAllowed(subscription, 'exportacao'),
      },
    });
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
