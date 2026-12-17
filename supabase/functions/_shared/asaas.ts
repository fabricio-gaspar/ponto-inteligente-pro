export interface AsaasEvent {
  eventId: string;
  eventType: string;
  paymentId: string;
  externalReference: string | null;
}

/** Ignore events from other systems that share the same Asaas account. */
export function isPontoInvoiceReference(reference: string | null): boolean {
  return reference !== null &&
    /^wf-ponto-invoice:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(reference);
}

export async function validWebhookToken(
  received: string | null,
  configured: string | undefined,
): Promise<boolean> {
  if (
    !received || !configured || configured.length < 32 ||
    configured.length > 255 || /\s/.test(configured)
  ) return false;
  const encode = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encode.encode(received)),
    crypto.subtle.digest("SHA-256", encode.encode(configured)),
  ]);
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) {
    difference |= a[index] ^ b[index];
  }
  return difference === 0;
}

export function parseAsaasEvent(input: unknown): AsaasEvent | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Evento inválido.");
  }
  const event = input as Record<string, unknown>;
  if (typeof event.event !== "string") {
    throw new Error("Tipo de evento inválido.");
  }
  if (!event.event.startsWith("PAYMENT_")) return null;
  if (
    !/^PAYMENT_[A-Z_]{1,80}$/.test(event.event) ||
    typeof event.id !== "string" || !event.id || event.id.length > 200
  ) {
    throw new Error("Identificador ou tipo do evento inválido.");
  }
  if (
    !event.payment || typeof event.payment !== "object" ||
    Array.isArray(event.payment)
  ) throw new Error("Cobrança ausente.");
  const payment = event.payment as Record<string, unknown>;
  if (
    typeof payment.id !== "string" || !payment.id || payment.id.length > 200
  ) throw new Error("Identificador da cobrança inválido.");
  if (
    payment.externalReference != null &&
    (typeof payment.externalReference !== "string" ||
      payment.externalReference.length > 200)
  ) throw new Error("Referência externa inválida.");
  return {
    eventId: event.id,
    eventType: event.event,
    paymentId: payment.id,
    externalReference: payment.externalReference as string | null ?? null,
  };
}

/** Read-only sandbox check; no payment or customer is created. */
export async function checkAsaasSandbox(
  apiKey: string | undefined,
  fetcher: typeof fetch = fetch,
): Promise<{ configured: boolean; state: string; accountStatus?: string }> {
  if (!apiKey) return { configured: false, state: "not_configured" };
  if (apiKey.startsWith("$aact_prod_")) {
    return { configured: true, state: "wrong_environment" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetcher(
      "https://api-sandbox.asaas.com/v3/myAccount/status/",
      {
        method: "GET",
        headers: {
          access_token: apiKey,
          accept: "application/json",
          "User-Agent": "WFDigitalPonto/1.0",
        },
        signal: controller.signal,
      },
    );
    if (!response.ok) {
      return {
        configured: true,
        state: response.status === 401 || response.status === 403
          ? "authorization_failed"
          : "unavailable",
      };
    }
    const body: unknown = await response.json();
    const general = body && typeof body === "object" && "general" in body
      ? (body as { general?: unknown }).general
      : undefined;
    return {
      configured: true,
      state: "connected",
      accountStatus: typeof general === "string" ? general : "UNKNOWN",
    };
  } catch {
    return { configured: true, state: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}
