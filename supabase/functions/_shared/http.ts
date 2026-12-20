const commonHeaders = {
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-device-id, x-device-secret, x-portal-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function configuredOrigins(): string[] {
  return (Deno.env.get("PUBLIC_APP_URL") || "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

// Origens confiáveis por padrão (preview/publicação Lovable e desenvolvimento local).
const DEFAULT_ORIGIN_PATTERNS: RegExp[] = [
  /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)?wfponto\.com\.br$/i,
  /^https:\/\/([a-z0-9-]+\.)*lovable\.app$/i,
  /^https:\/\/([a-z0-9-]+\.)*lovableproject\.com$/i,
  /^http:\/\/localhost(:\d+)?$/i,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/i,
];

function isDefaultAllowedOrigin(origin: string): boolean {
  return DEFAULT_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
}

export function requestOrigin(req: Request): string | null {
  return req.headers.get("origin")?.replace(/\/$/, "") || null;
}

export function isAllowedOrigin(req: Request): boolean {
  const origin = requestOrigin(req);
  if (!origin) return true;
  return configuredOrigins().includes(origin) || isDefaultAllowedOrigin(origin);
}

export function corsHeaders(req: Request): HeadersInit {
  const origin = requestOrigin(req);
  const allowed = origin && isAllowedOrigin(req)
    ? origin
    : configuredOrigins()[0] || "";
  return {
    ...commonHeaders,
    ...(allowed ? { "Access-Control-Allow-Origin": allowed } : {}),
  };
}

export function json(req: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export function handlePreflight(req: Request): Response | null {
  if (req.method !== "OPTIONS") return null;
  if (!isAllowedOrigin(req)) {
    return json(req, { error: "Origem não autorizada." }, 403);
  }
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export function requirePost(req: Request): void {
  if (req.method !== "POST") {
    throw new HttpError(405, "Método não permitido.");
  }
  if (!isAllowedOrigin(req)) {
    throw new HttpError(403, "Origem não autorizada.");
  }
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = "REQUEST_ERROR",
  ) {
    super(message);
  }
}

export function errorResponse(req: Request, cause: unknown): Response {
  if (cause instanceof HttpError) {
    return json(req, { error: cause.message, code: cause.code }, cause.status);
  }
  console.error(cause);
  return json(req, {
    error: "Não foi possível concluir a operação.",
    code: "INTERNAL_ERROR",
  }, 500);
}
