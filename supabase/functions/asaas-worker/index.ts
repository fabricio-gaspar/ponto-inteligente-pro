import { serviceClient } from "../_shared/access.ts";
import { validWebhookToken } from "../_shared/asaas.ts";
import { processReservedAutomaticCharge } from "../_shared/asaas-auto-issue.ts";
import {
  createGatewayPayment,
  type GatewayConfig,
  GatewayError,
  getGatewayPayment,
  verifyGatewayCustomer,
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
  // Bound each invocation so a slow provider cannot outlive the scheduler.
  const deadline = Date.now() + 20_000;
  for (let index = 0; index < 10; index++) {
    if (Date.now() >= deadline) break;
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
  let issued = 0;
  let ambiguous = 0;
  if (
    Deno.env.get("ASAAS_AUTO_CHARGES_ENABLED") === "true" &&
    Deno.env.get("ASAAS_CHARGES_ENABLED") === "true"
  ) {
    for (let index = 0; index < 10; index++) {
      if (Date.now() >= deadline) break;
      const { data: charge, error } = await service.rpc(
        "master_claim_auto_gateway_charge",
        { p_environment: environment },
      );
      if (error) {
        return new Response(
          "Não foi possível reservar a cobrança automática.",
          { status: 500 },
        );
      }
      if (!charge || charge.empty) break;
      try {
        const outcome = await processReservedAutomaticCharge(charge, {
          verify: (item) =>
            verifyGatewayCustomer(
              settings,
              item.customer_id,
              item.organization_id,
            ),
          create: (item) =>
            createGatewayPayment(settings, {
              customer_id: item.customer_id,
              billing_type: "UNDEFINED",
              amount_cents: item.amount_cents,
              due_on: item.due_on,
              external_reference: item.external_reference,
            }),
          finish: async (id, state, payment) => {
            const { data, error } = await service.rpc(
              "master_gateway_service",
              {
                p_action: "finish_charge",
                p_payload: { charge_id: id, state, ...payment },
              },
            );
            if (error || !data) throw new GatewayError("database_unavailable");
            return data;
          },
        });
        if (outcome === "issued") issued++;
        else if (outcome === "review") reviewed++;
        else ambiguous++;
      } catch {
        return new Response(
          "Não foi possível registrar o resultado da cobrança.",
          { status: 500 },
        );
      }
    }
  }
  return new Response(
    JSON.stringify({ processed, reviewed, issued, ambiguous }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
});
