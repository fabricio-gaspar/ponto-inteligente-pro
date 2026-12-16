import { parseAsaasEvent, validWebhookToken } from '../_shared/asaas.ts';
import { serviceClient } from '../_shared/access.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Método não permitido.', { status: 405 });
  const token = Deno.env.get('ASAAS_WEBHOOK_AUTH_TOKEN');
  if (!await validWebhookToken(req.headers.get('asaas-access-token'), token)) return new Response('Não autorizado.', { status: 401 });
  try {
    const length = Number(req.headers.get('content-length') || 0);
    if (length > 100_000) return new Response('Evento muito grande.', { status: 413 });
    const raw = await req.text();
    if (raw.length > 100_000) return new Response('Evento muito grande.', { status: 413 });
    const event = parseAsaasEvent(JSON.parse(raw));
    if (!event) return new Response('Ignorado.', { status: 200 });
    const { error } = await serviceClient().rpc('master_asaas_ingest', {
      p_event_id: event.eventId, p_event_type: event.eventType,
      p_payment_id: event.paymentId, p_reference: event.externalReference,
    });
    if (error) return new Response('Não foi possível registrar o evento.', { status: 500 });
    return new Response('Recebido.', { status: 200 });
  } catch { return new Response('Evento inválido.', { status: 400 }); }
});
