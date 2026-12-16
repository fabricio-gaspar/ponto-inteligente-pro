import { authorizeMaster } from "../_shared/master-auth.ts";
import { serviceClient } from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";
import {
  createGatewayPayment,
  findGatewayPayment,
  type GatewayConfig,
  GatewayError,
  verifyGatewayCustomer,
} from "../_shared/asaas-gateway.ts";

function config(): GatewayConfig {
  const environment = Deno.env.get("ASAAS_ENVIRONMENT") || "sandbox";
  if (environment !== "sandbox" && environment !== "production") {
    throw new HttpError(500, "Ambiente de cobrança inválido.");
  }
  return {
    environment,
    apiKey: Deno.env.get(
      environment === "sandbox"
        ? "ASAAS_SANDBOX_API_KEY"
        : "ASAAS_PRODUCTION_API_KEY",
    ) || "",
    productionEnabled: Deno.env.get("ASAAS_PRODUCTION_ENABLED") === "true",
  };
}
Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  try {
    requirePost(req);
    const body = await req.json() as {
      action?: string;
      invoiceId?: string;
      billingType?: string;
      requestId?: string;
      chargeId?: string;
    };
    const { client } = await authorizeMaster(req, "billing.write");
    const settings = config();
    if (body.action === "reconcile") {
      if (!body.chargeId) throw new HttpError(400, "Cobrança inválida.");
      const { data: charge, error } = await client.rpc("master_gateway", {
        p_action: "reconcile_prepare",
        p_payload: { charge_id: body.chargeId },
      });
      if (error || !charge || charge.environment !== settings.environment) {
        throw new HttpError(409, "Cobrança ou ambiente indisponível.");
      }
      const service = serviceClient();
      let payment;
      try {
        payment = await findGatewayPayment(settings, charge.external_reference);
      } catch (cause) {
        if (
          cause instanceof GatewayError && cause.code === "multiple_payments"
        ) {
          const { error: reviewError } = await service.rpc(
            "master_gateway_service",
            { p_action: "mark_review", p_payload: { charge_id: charge.id } },
          );
          if (reviewError) {
            throw new HttpError(
              503,
              "Não foi possível registrar a revisão da cobrança.",
            );
          }
          return json(req, {
            state: "review",
            message: "Mais de uma cobrança encontrada; confira no Asaas.",
          });
        }
        throw cause;
      }
      if (!payment) {
        return json(req, {
          state: charge.state,
          message:
            "Nenhuma cobrança localizada por enquanto. Consulte novamente sem emitir outra.",
        });
      }
      const { data: finished, error: finishError } = await service.rpc(
        "master_gateway_service",
        {
          p_action: "finish_charge",
          p_payload: { charge_id: charge.id, state: "issued", ...payment },
        },
      );
      if (finishError || !finished) {
        throw new HttpError(503, "Não foi possível registrar a consulta.");
      }
      if (finished.state === "review") {
        return json(req, {
          state: "review",
          message: "Os dados não conferem; a cobrança exige revisão.",
        });
      }
      const { error: queueError } = await service.rpc(
        "master_gateway_service",
        {
          p_action: "ingest",
          p_payload: {
            environment: settings.environment,
            event_id: `manual:${crypto.randomUUID()}`,
            event_type: "PAYMENT_MANUAL_RECONCILIATION",
            payment_id: payment.payment_id,
            external_reference: payment.external_reference,
          },
        },
      );
      if (queueError) {
        throw new HttpError(
          503,
          "Cobrança localizada, mas a conciliação não pôde ser agendada.",
        );
      }
      return json(req, {
        state: "issued",
        message: "Cobrança localizada e enviada para conciliação.",
      });
    }
    if (
      body.action !== "issue" || !body.invoiceId || !body.requestId ||
      !["PIX", "BOLETO", "UNDEFINED"].includes(body.billingType || "")
    ) throw new HttpError(400, "Dados da cobrança inválidos.");
    if (Deno.env.get("ASAAS_CHARGES_ENABLED") !== "true") {
      throw new HttpError(409, "Emissão de cobranças ainda não está ativada.");
    }
    const { data: prepared, error: prepareError } = await client.rpc(
      "master_gateway",
      {
        p_action: "prepare",
        p_payload: {
          invoice_id: body.invoiceId,
          environment: settings.environment,
        },
      },
    );
    if (prepareError || !prepared) {
      throw new HttpError(400, "Fatura ou cliente de cobrança não disponível.");
    }
    await verifyGatewayCustomer(
      settings,
      prepared.customer_id,
      prepared.organization_id,
    );
    const { data: charge, error: reserveError } = await client.rpc(
      "master_gateway",
      {
        p_action: "reserve",
        p_payload: {
          invoice_id: body.invoiceId,
          environment: settings.environment,
          billing_type: body.billingType,
          request_id: body.requestId,
        },
      },
    );
    if (reserveError || !charge) {
      throw new HttpError(
        409,
        "Não foi possível reservar a cobrança. Verifique o estado da fatura.",
      );
    }
    if (charge.replayed) {
      return json(req, { state: charge.state, replayed: true });
    }
    const service = serviceClient();
    try {
      if (charge.customer_id !== prepared.customer_id) {
        throw new GatewayError("customer_reference_mismatch");
      }
      const payment = await createGatewayPayment(settings, {
        customer_id: charge.customer_id,
        billing_type: charge.billing_type,
        amount_cents: charge.amount_cents,
        due_on: charge.due_on,
        external_reference: charge.external_reference,
      });
      const { data: finished, error } = await service.rpc(
        "master_gateway_service",
        {
          p_action: "finish_charge",
          p_payload: { charge_id: charge.id, state: "issued", ...payment },
        },
      );
      if (error || !finished) throw new GatewayError("result_unavailable");
      return json(req, { state: finished.state, replayed: false });
    } catch {
      // A timeout may occur after Asaas accepted the POST. Never retry it automatically.
      await service.rpc("master_gateway_service", {
        p_action: "finish_charge",
        p_payload: { charge_id: charge.id, state: "ambiguous" },
      });
      return json(req, {
        state: "ambiguous",
        message:
          "Resultado incerto: consulte o provedor antes de emitir novamente.",
      }, 202);
    }
  } catch (cause) {
    if (cause instanceof GatewayError) {
      return json(req, {
        error: "Não foi possível validar o cliente de cobrança.",
        code: cause.code,
      }, 409);
    }
    return errorResponse(req, cause);
  }
});
