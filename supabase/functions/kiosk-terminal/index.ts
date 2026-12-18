import { z } from "npm:zod@4.6.6";
import { authorizeDevice, serviceClient } from "../_shared/access.ts";
import { requirePaidFeature } from "../_shared/paid-access.ts";
import { workdayKey } from "../_shared/workday.ts";
import { requiresBiometrics } from "../_shared/biometric-policy.ts";
import {
  corsHeaders,
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";

const hex = (bytes: Uint8Array) =>
  [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
async function digest(value: string) {
  return hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    ),
  );
}
function timezone(value: string | null) {
  try {
    const zone = value || "America/Sao_Paulo";
    new Intl.DateTimeFormat("pt-BR", { timeZone: zone });
    return zone;
  } catch {
    return "America/Sao_Paulo";
  }
}
Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  try {
    requirePost(req);
    const parsed = z.discriminatedUnion("action", [
      z.object({ action: z.literal("pair"), code: z.string().max(64), slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80).optional() }),
      z.object({ action: z.literal("status") }),
      z.object({
        action: z.literal("today"),
        employeeId: z.guid(),
        sessionId: z.guid().optional(),
      }),
    ]).safeParse(await req.json());
    if (!parsed.success) {
      throw new HttpError(400, "Dados do terminal inválidos.");
    }
    const body = parsed.data;
    const client = serviceClient();
    if (body.action === "pair") {
      const code = body.code.replace(/[-\s]/g, "").toLowerCase();
      if (!/^[0-9a-f]{32}$/.test(code)) {
        throw new HttpError(400, "Código inválido ou expirado.");
      }
      const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
      const args = {
        p_hash: await digest(code),
        p_secret_hash: await digest(secret),
      };
      const { data, error } = body.slug
        ? await client.rpc("claim_kiosk_pairing_for_tenant", { ...args, p_slug: body.slug })
        : await client.rpc("claim_kiosk_pairing", args);
      if (error || !data?.public_id) {
        throw new HttpError(400, "Código inválido ou expirado.");
      }
      return new Response(JSON.stringify({ paired: true }), {
        status: 201,
        headers: {
          ...corsHeaders(req),
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Set-Cookie":
            `__Host-ponto-terminal=${data.public_id}.${secret}; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Strict`,
        },
      });
    }
    const device = await authorizeDevice(req);
    if (!device.companyId) {
      throw new HttpError(403, "Terminal sem estabelecimento autorizado.");
    }
    await requirePaidFeature(device.organizationId, "kiosk");
    const [
      { data: company, error: companyError },
      { data: organization, error: orgError },
    ] = await Promise.all([
      client.from("companies").select("id,nome,ativo,rep_config").eq(
        "id",
        device.companyId,
      ).eq("organization_id", device.organizationId).maybeSingle(),
      client.from("organizations").select("id,nome,slug,status,timezone").eq(
        "id",
        device.organizationId,
      ).maybeSingle(),
    ]);
    if (
      companyError || orgError || !company?.ativo || !organization ||
      !["ATIVA", "ativa", "active", "ACTIVE"].includes(organization.status)
    ) throw new HttpError(403, "Empresa indisponível para este terminal.");
    const config = (company.rep_config || {}) as Record<string, unknown>;
    const registrationRequired = config.exigirMatriculaQuiosque !== false;
    const biometricsRequired = requiresBiometrics(config);
    const zone = timezone(organization.timezone);
    if (body.action === "status") {
      return json(req, {
        organizationId: device.organizationId,
        companyId: device.companyId,
        companyName: company.nome,
        organizationName: organization.nome,
        organizationSlug: organization.slug,
        timezone: zone,
        registrationRequired,
        biometricsRequired,
        locationRequired: config.exigirLocalizacao === true ||
          config.validarPerimetro === true,
        fullscreenAuto: config.fullscreenAuto !== false,
        soundEnabled: config.somConfirmacao !== false,
        autoReturn: config.retornoAutomatico !== false,
        returnSeconds: typeof config.tempoRetorno === "number" &&
            Number.isFinite(config.tempoRetorno)
          ? Math.min(30, Math.max(1, config.tempoRetorno))
          : 5,
      });
    }
    const { data: employee, error: employeeError } = await client.from(
      "employees",
    ).select("id").eq("id", body.employeeId).eq(
      "organization_id",
      device.organizationId,
    ).eq("empresa_id", device.companyId).eq("ativo", true).maybeSingle();
    if (employeeError || !employee) {
      throw new HttpError(404, "Funcionário não disponível neste terminal.");
    }
    if (biometricsRequired || !registrationRequired || body.sessionId) {
      if (!body.sessionId) {
        throw new HttpError(403, "Validação facial necessária.");
      }
      const { data: session, error } = await client.from("biometric_sessions")
        .select("status,expires_at,consumed_at").eq("id", body.sessionId).eq(
          "organization_id",
          device.organizationId,
        ).eq("employee_id", body.employeeId).eq("device_id", device.deviceId)
        .maybeSingle();
      const passed = session?.status === "passed" &&
        Date.parse(session.expires_at) > Date.now();
      const consumed = session?.status === "consumed" && session.consumed_at &&
        Date.parse(session.consumed_at) > Date.now() - 120_000;
      if (error || (!passed && !consumed)) {
        throw new HttpError(403, "Validação facial indisponível ou expirada.");
      }
    }
    const start = new Date(Date.now() - 48 * 3_600_000).toISOString();
    const { data: punches, error } = await client.from("punches").select(
      "id,timestamp,type",
    ).eq("organization_id", device.organizationId).eq(
      "empresa_id",
      device.companyId,
    ).eq("employee_id", body.employeeId).eq("status", "ATIVO").gte(
      "timestamp",
      start,
    ).order("timestamp").limit(101);
    if (error || !punches || punches.length > 100) {
      throw new HttpError(
        503,
        "Não foi possível consultar as marcações de hoje.",
      );
    }
    const day = workdayKey(new Date().toISOString(), zone);
    const items = (punches || []).filter((punch) =>
      workdayKey(punch.timestamp, zone) === day
    );
    return json(req, {
      items,
      nextType: items.length % 2 === 0 ? "ENTRADA" : "SAIDA",
    });
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
