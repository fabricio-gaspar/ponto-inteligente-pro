import {
  isForeignBrowserDeviceRequest,
  readDeviceCredentials,
} from "./device-credentials.ts";
export { hasDeviceCredentials } from "./device-credentials.ts";
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2";
import { HttpError } from "./http.ts";

export type OrganizationRole =
  | "owner"
  | "admin"
  | "manager"
  | "operator"
  | "auditor";

export interface UserAccess {
  kind: "user";
  userId: string;
  role: OrganizationRole | "platform_admin";
}

export interface DeviceAccess {
  kind: "device";
  deviceId: string;
  organizationId: string;
  companyId: string | null;
}

export function serviceClient(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new HttpError(
      500,
      "Configuração do backend incompleta.",
      "SERVER_CONFIG",
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function bearerToken(req: Request): string | null {
  const authorization = req.headers.get("authorization") || "";
  const [scheme, token] = authorization.split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token : null;
}

export async function authorizeUser(
  req: Request,
  organizationId: string,
  allowedRoles: OrganizationRole[] = [
    "owner",
    "admin",
    "manager",
    "operator",
    "auditor",
  ],
): Promise<UserAccess> {
  const token = bearerToken(req);
  if (!token) {
    throw new HttpError(401, "Autenticação necessária.", "AUTH_REQUIRED");
  }

  const supabase = serviceClient();
  const { data: authData, error: authError } = await supabase.auth.getUser(
    token,
  );
  if (authError || !authData.user) {
    throw new HttpError(401, "Sessão inválida ou expirada.", "INVALID_SESSION");
  }
  const userId = authData.user.id;

  const [
    { data: platformAdmin },
    { data: membership, error: membershipError },
  ] = await Promise.all([
    supabase
      .from("platform_administrators")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("organization_memberships")
      .select("role, ativo")
      .eq("organization_id", organizationId)
      .eq("user_id", userId)
      .eq("ativo", true)
      .maybeSingle(),
  ]);

  if (platformAdmin) {
    return { kind: "user", userId, role: "platform_admin" };
  }
  if (
    membershipError || !membership || !allowedRoles.includes(membership.role)
  ) {
    throw new HttpError(403, "Sem permissão nesta organização.", "FORBIDDEN");
  }
  return { kind: "user", userId, role: membership.role };
}

async function sha256(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function authorizeDevice(
  req: Request,
  expectedOrganizationId?: string,
): Promise<DeviceAccess> {
  if (isForeignBrowserDeviceRequest(req)) {
    throw new HttpError(
      403,
      "Solicitação do dispositivo recusada por origem incompatível.",
      "DEVICE_ORIGIN_MISMATCH",
    );
  }
  const credentials = readDeviceCredentials(req);
  const publicId = credentials?.publicId;
  const secret = credentials?.secret;
  if (!publicId || !secret) {
    throw new HttpError(
      401,
      "Credenciais do dispositivo ausentes.",
      "DEVICE_AUTH_REQUIRED",
    );
  }

  const supabase = serviceClient();
  const { data: device, error } = await supabase
    .from("kiosk_devices")
    .select("id, organization_id, company_id, secret_hash, status")
    .eq("public_id", publicId)
    .maybeSingle();
  if (error || !device || device.status !== "active") {
    throw new HttpError(401, "Dispositivo não autorizado.", "INVALID_DEVICE");
  }
  if (
    expectedOrganizationId && device.organization_id !== expectedOrganizationId
  ) {
    throw new HttpError(
      403,
      "Dispositivo pertence a outra organização.",
      "DEVICE_TENANT_MISMATCH",
    );
  }

  const suppliedHash = await sha256(secret);
  if (!constantTimeEqual(suppliedHash, device.secret_hash)) {
    throw new HttpError(401, "Dispositivo não autorizado.", "INVALID_DEVICE");
  }

  const [{ data: organization, error: organizationError }, companyResult] =
    await Promise.all([
      supabase.from("organizations").select("status").eq(
        "id",
        device.organization_id,
      ).maybeSingle(),
      device.company_id
        ? supabase.from("companies").select("ativo").eq("id", device.company_id)
          .eq("organization_id", device.organization_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
  if (
    organizationError || !organization ||
    !["ATIVA", "ativa", "active", "ACTIVE"].includes(organization.status) ||
    (device.company_id && (companyResult.error || !companyResult.data?.ativo))
  ) {
    throw new HttpError(401, "Dispositivo não autorizado.", "INVALID_DEVICE");
  }

  await supabase
    .from("kiosk_devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", device.id);

  return {
    kind: "device",
    deviceId: device.id,
    organizationId: device.organization_id,
    companyId: device.company_id,
  };
}
