import { hasTerminalCookie } from "../_shared/device-credentials.ts";
import { z } from "npm:zod@4.6.6";
import {
  authorizeDevice,
  authorizeUser,
  hasDeviceCredentials,
  serviceClient,
} from "../_shared/access.ts";
import { requirePaidFeature } from "../_shared/paid-access.ts";
import { readAllPages } from "../_shared/paginated-read.ts";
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
    const parsed = z.object({
      organizationId: z.guid(),
      registration: z.string().trim().min(1).max(64).optional(),
    }).safeParse(await req.json());
    if (!parsed.success) {
      throw new HttpError(400, "Confira a organização e matrícula.");
    }
    const { organizationId, registration } = parsed.data;
    let companyId: string | null = null;
    if (hasDeviceCredentials(req)) {
      companyId = (await authorizeDevice(req, organizationId)).companyId;
    } else {await authorizeUser(req, organizationId, [
        "owner",
        "admin",
        "manager",
        "operator",
      ]);}
    if (hasTerminalCookie(req) && !registration) {
      throw new HttpError(
        400,
        "Informe a matrícula para consultar o cadastro.",
        "REGISTRATION_REQUIRED",
      );
    }
    await requirePaidFeature(organizationId, "kiosk");
    const client = serviceClient();
    const data = await readAllPages((from, to) => {
      let query = client.from("employees").select(
        "id, organization_id, nome, matricula, empresa_id, facial_enabled, biometric_requested, ativo",
      )
        .eq("organization_id", organizationId).eq("ativo", true).order("id");
      if (companyId) query = query.eq("empresa_id", companyId);
      if (registration) query = query.eq("matricula", registration);
      return query.range(from, to);
    });
    return json(req, { employees: data });
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
