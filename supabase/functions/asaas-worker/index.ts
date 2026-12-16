import { serviceClient } from "../_shared/access.ts";
import { validWebhookToken } from "../_shared/asaas.ts";
import {
  type GatewayConfig,
  GatewayError,
  getGatewayPayment,
} from "../_shared/asaas-gateway.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Método não permitido.", { status: 405 });
  }
  if (
    !await validWebhookToken(
      req.headers.get("x-master-worker-token"),
      Deno.env.get("MASTER_WORKER_TOKEN"),
    )
  ) return new Response("Não autorizado.", { status: 401 });
  const environment = Deno.env.get("ASAAS_ENVIRONMENT") || "sandbox";
  if (
    (environment !== "sandbox" && environment !== "production") ||
    Deno.env.get("ASAAS_RECONCILIATION_ENABLED") !== "true"
  ) return new Response("Processamento desativado.", { status: 503 });
  const settings: GatewayConfig = {
    environment,
    apiKey: Deno.env.get(
      environment === "sandbox"
        ? "ASAAS_SANDBOX_API_KEY"
        : "ASAAS_PRODUCTION_API_KEY",
    ) || "",
    productionEnabled: Deno.env.get("ASAAS_PRODUCTION_ENABLED") === "true",
  };
  if (
    !settings.apiKey ||
    (environment === "production" && !settings.productionEnabled)
  ) {
    return new Response("Integração não configurada.", { status: 503 });
  }
  const service = serviceClient();
  let processed = 0;
  let reviewed = 0;
  for (let index = 0; index < 10; index++) {
    const { data: claim, error } = await service.rpc("master_gateway_service", {
      p_action: "claim",
      p_payload: { environment },
    });
    if (error) {
      return new Response("Não foi possível consultar a fila.", {
        status: 500,
      });
    }
    if (!claim || claim.empty) break;
    try {
      const payment = await getGatewayPayment(settings, claim.payment_id);
      const { data: result, error: applyError } = await service.rpc(
        "master_gateway_service",
        {
          p_action: "apply",
          p_payload: {
            event_id: claim.event_id,
            lease_id: claim.lease_id,
            ...payment,
          },
        },
      );
      if (applyError) throw new GatewayError("database_unavailable");
      if (result?.status === "review") reviewed++;
      else processed++;
    } catch (cause) {
      const code = cause instanceof GatewayError
        ? cause.code
        : "provider_unavailable";
      await service.rpc("master_gateway_service", {
        p_action: "fail",
        p_payload: {
          event_id: claim.event_id,
          lease_id: claim.lease_id,
          error_code: code,
        },
      });
    }
  }
  return new Response(JSON.stringify({ processed, reviewed }), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
});
