import {
  isPontoInvoiceReference,
  parseAsaasEvent,
  validWebhookToken,
} from "../_shared/asaas.ts";
import { serviceClient } from "../_shared/access.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Método não permitido.", { status: 405 });
  }
  const token = Deno.env.get("ASAAS_WEBHOOK_AUTH_TOKEN");
  if (!await validWebhookToken(req.headers.get("asaas-access-token"), token)) {
    return new Response("Não autorizado.", { status: 401 });
  }
  const environment = Deno.env.get("ASAAS_ENVIRONMENT") || "sandbox";
  if (environment !== "sandbox" && environment !== "production") {
    return new Response("Ambiente não configurado.", { status: 503 });
  }
  try {
    const length = Number(req.headers.get("content-length") || 0);
    if (length > 100_000) {
      return new Response("Evento muito grande.", { status: 413 });
    }
    if (!req.body) return new Response("Evento inválido.", { status: 400 });
    const reader = req.body.getReader();
    const decoder = new TextDecoder();
    let raw = "";
    let size = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 100_000) {
        await reader.cancel();
        return new Response("Evento muito grande.", { status: 413 });
      }
      raw += decoder.decode(part.value, { stream: true });
    }
    raw += decoder.decode();
    const event = parseAsaasEvent(JSON.parse(raw));
    if (!event || !isPontoInvoiceReference(event.externalReference)) {
      return new Response("Ignorado.", { status: 200 });
    }
    const { error } = await serviceClient().rpc("master_gateway_service", {
      p_action: "ingest",
      p_payload: {
        event_id: event.eventId,
        event_type: event.eventType,
        payment_id: event.paymentId,
        external_reference: event.externalReference,
        environment,
      },
    });
    if (error) {
      return new Response("Não foi possível registrar o evento.", {
        status: 500,
      });
    }
    return new Response("Recebido.", { status: 200 });
  } catch {
    return new Response("Evento inválido.", { status: 400 });
  }
});
