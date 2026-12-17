export type GatewayEnvironment = "sandbox" | "production";
export interface GatewayConfig {
  environment: GatewayEnvironment;
  apiKey: string;
  productionEnabled: boolean;
}
export interface GatewayPayment {
  payment_id: string;
  customer_id: string;
  external_reference: string;
  amount_cents: number;
  due_on: string;
  provider_status: string;
  paid_on: string | null;
  method: "pix" | "boleto" | "card" | "other";
  invoice_url: string | null;
}
export class GatewayError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

type RequestMethod = "GET" | "POST";
function baseUrl(config: GatewayConfig): string {
  if (!config.apiKey) throw new GatewayError("not_configured");
  if (config.environment === "production" && !config.productionEnabled) {
    throw new GatewayError("production_disabled");
  }
  if (
    config.environment === "sandbox" && config.apiKey.startsWith("$aact_prod_")
  ) throw new GatewayError("wrong_environment");
  if (
    config.environment === "production" &&
    config.apiKey.startsWith("$aact_hmlg_")
  ) throw new GatewayError("wrong_environment");
  return config.environment === "sandbox"
    ? "https://api-sandbox.asaas.com/v3"
    : "https://api.asaas.com/v3";
}
async function request(
  config: GatewayConfig,
  path: string,
  method: RequestMethod,
  body: unknown,
  fetcher: typeof fetch,
): Promise<unknown> {
  const base = baseUrl(config);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetcher(`${base}${path}`, {
      method,
      headers: {
        access_token: config.apiKey,
        accept: "application/json",
        "content-type": "application/json",
        "User-Agent": "WFDigitalPonto/1.0",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new GatewayError(
        response.status === 401 || response.status === 403
          ? "authorization_failed"
          : response.status === 429
          ? "rate_limited"
          : "provider_unavailable",
      );
    }
    try {
      return await response.json();
    } catch {
      throw new GatewayError("invalid_response");
    }
  } catch (error) {
    if (error instanceof GatewayError) throw error;
    throw new GatewayError("provider_unavailable");
  } finally {
    clearTimeout(timer);
  }
}
function object(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new GatewayError("invalid_response");
  }
  return input as Record<string, unknown>;
}
function cents(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new GatewayError("invalid_amount");
  }
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw new GatewayError("invalid_amount");
  const result = Number(match[1]) * 100 +
    Number((match[2] || "").padEnd(2, "0"));
  if (!Number.isSafeInteger(result) || result <= 0) {
    throw new GatewayError("invalid_amount");
  }
  return result;
}
function invoiceUrl(input: unknown): string | null {
  if (input == null || input === "") return null;
  if (typeof input !== "string" || input.length > 1000) {
    throw new GatewayError("invalid_invoice_url");
  }
  try {
    const url = new URL(input);
    if (
      url.protocol !== "https:" || url.username || url.password ||
      !(url.hostname === "asaas.com" || url.hostname.endsWith(".asaas.com"))
    ) throw new Error();
    return url.href;
  } catch {
    throw new GatewayError("invalid_invoice_url");
  }
}
export function normalizeGatewayPayment(input: unknown): GatewayPayment {
  const p = object(input);
  if (
    typeof p.id !== "string" || !/^pay_[A-Za-z0-9_]{1,196}$/.test(p.id) ||
    typeof p.customer !== "string" || !/^cus_[A-Za-z0-9]+$/.test(p.customer) ||
    typeof p.externalReference !== "string" ||
    !/^wf-ponto-invoice:[0-9a-f-]{36}$/i.test(p.externalReference) ||
    typeof p.dueDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(p.dueDate) ||
    typeof p.status !== "string" || !/^[A-Z_]{1,80}$/.test(p.status)
  ) throw new GatewayError("invalid_response");
  const paidDate = p.paymentDate ?? p.clientPaymentDate ?? null;
  if (
    paidDate !== null &&
    (typeof paidDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(paidDate))
  ) throw new GatewayError("invalid_response");
  const methods: Record<string, GatewayPayment["method"]> = {
    PIX: "pix",
    BOLETO: "boleto",
    CREDIT_CARD: "card",
  };
  return {
    payment_id: p.id,
    customer_id: p.customer,
    external_reference: p.externalReference,
    amount_cents: cents(p.value),
    due_on: p.dueDate,
    provider_status: p.status,
    paid_on: paidDate as string | null,
    method: methods[String(p.billingType)] || "other",
    invoice_url: invoiceUrl(p.invoiceUrl),
  };
}
export async function verifyGatewayCustomer(
  config: GatewayConfig,
  customerId: string,
  organizationId: string,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  if (
    !/^cus_[A-Za-z0-9]+$/.test(customerId) ||
    !/^[0-9a-f-]{36}$/i.test(organizationId)
  ) throw new GatewayError("invalid_customer");
  const customer = object(
    await request(
      config,
      `/customers/${encodeURIComponent(customerId)}`,
      "GET",
      undefined,
      fetcher,
    ),
  );
  if (
    customer.id !== customerId ||
    customer.externalReference !== `wf-ponto-org:${organizationId}`
  ) throw new GatewayError("customer_reference_mismatch");
  if (customer.notificationDisabled !== true) {
    throw new GatewayError("provider_notifications_enabled");
  }
}
export async function createGatewayPayment(
  config: GatewayConfig,
  input: {
    customer_id: string;
    billing_type: "PIX" | "BOLETO" | "UNDEFINED";
    amount_cents: number;
    due_on: string;
    external_reference: string;
  },
  fetcher: typeof fetch = fetch,
): Promise<GatewayPayment> {
  if (
    !Number.isSafeInteger(input.amount_cents) || input.amount_cents <= 0 ||
    input.amount_cents > 99999999999999 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.due_on) ||
    !/^cus_[A-Za-z0-9]+$/.test(input.customer_id) ||
    !/^wf-ponto-invoice:[0-9a-f-]{36}$/i.test(input.external_reference) ||
    !["PIX", "BOLETO", "UNDEFINED"].includes(input.billing_type)
  ) throw new GatewayError("invalid_request");
  const response = await request(config, "/payments", "POST", {
    customer: input.customer_id,
    billingType: input.billing_type,
    value: input.amount_cents / 100,
    dueDate: input.due_on,
    externalReference: input.external_reference,
  }, fetcher);
  return normalizeGatewayPayment(response);
}
export async function getGatewayPayment(
  config: GatewayConfig,
  paymentId: string,
  fetcher: typeof fetch = fetch,
): Promise<GatewayPayment> {
  if (!/^pay_[A-Za-z0-9_]{1,196}$/.test(paymentId)) {
    throw new GatewayError("invalid_payment");
  }
  return normalizeGatewayPayment(
    await request(
      config,
      `/payments/${encodeURIComponent(paymentId)}`,
      "GET",
      undefined,
      fetcher,
    ),
  );
}
// A missing result is inconclusive: never issue a second POST from this lookup.
export async function findGatewayPayment(
  config: GatewayConfig,
  externalReference: string,
  fetcher: typeof fetch = fetch,
): Promise<GatewayPayment | null> {
  if (!/^wf-ponto-invoice:[0-9a-f-]{36}$/i.test(externalReference)) {
    throw new GatewayError("invalid_reference");
  }
  const result = object(
    await request(
      config,
      `/payments?externalReference=${
        encodeURIComponent(externalReference)
      }&limit=2`,
      "GET",
      undefined,
      fetcher,
    ),
  );
  if (
    !Array.isArray(result.data) || typeof result.totalCount !== "number" ||
    !Number.isSafeInteger(result.totalCount) || result.totalCount < 0 ||
    typeof result.hasMore !== "boolean"
  ) throw new GatewayError("invalid_response");
  if (result.totalCount > 1 || result.data.length > 1 || result.hasMore) {
    throw new GatewayError("multiple_payments");
  }
  if (result.totalCount === 0 && result.data.length === 0) return null;
  if (result.totalCount !== 1 || result.data.length !== 1) {
    throw new GatewayError("invalid_response");
  }
  const payment = normalizeGatewayPayment(result.data[0]);
  if (payment.external_reference !== externalReference) {
    throw new GatewayError("reference_mismatch");
  }
  return payment;
}
