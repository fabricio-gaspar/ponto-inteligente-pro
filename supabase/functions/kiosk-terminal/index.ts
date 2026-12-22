import { z } from "npm:zod@4.6.6";
import { timingSafeEqual } from "node:crypto";
import {
  authorizeDevice,
  authorizeUser,
  serviceClient,
} from "../_shared/access.ts";
import { readDeviceCredentials } from "../_shared/device-credentials.ts";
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
      z.object({
        action: z.literal("pair"),
        code: z.string().max(64),
        slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80).optional(),
      }),
      z.object({ action: z.literal("status") }),
      z.object({ action: z.literal("disconnect") }).strict(),
      z.object({ action: z.literal("history") }),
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
      const numeric = /^[0-9]{8}$/.test(code);
      // Log only shape metadata; never log a pairing code or device credential.
      console.info("kiosk_pair_attempt", {
        codeLength: code.length,
        codeFormat: numeric
          ? "numeric"
          : /^[0-9a-f]{32}$/.test(code)
          ? "legacy"
          : "invalid",
        slugPresent: !!body.slug,
        slugHasKioskSuffix: body.slug?.endsWith("-quiosque") ?? false,
      });
      if (!numeric && !/^[0-9a-f]{32}$/.test(code)) {
        throw new HttpError(400, "Código inválido ou expirado.");
      }
      if (numeric && !body.slug) {
        throw new HttpError(
          400,
          "Abra o endereço do quiosque da sua empresa para usar este código.",
        );
      }
      const secret = hex(crypto.getRandomValues(new Uint8Array(32)));
      const secretHash = await digest(secret);
      let publicId: string | undefined;
      if (numeric) {
        const { data, error } = await client.rpc(
          "claim_numeric_kiosk_pairing_for_tenant",
          { p_code: code, p_secret_hash: secretHash, p_slug: body.slug },
        );
        if (error || data?.status === "unavailable") {
          throw new HttpError(503, "Não foi possível validar o código agora.");
        }
        if (data?.status === "limited") {
          throw new HttpError(429, "Muitas tentativas. Aguarde cinco minutos.");
        }
        if (data?.status !== "paired" || !data.public_id) {
          throw new HttpError(400, "Código inválido ou expirado.");
        }
        publicId = data.public_id;
      } else {
        const args = { p_hash: await digest(code), p_secret_hash: secretHash };
        const { data, error } = body.slug
          ? await client.rpc("claim_kiosk_pairing_for_tenant", {
            ...args,
            p_slug: body.slug,
          })
          : await client.rpc("claim_kiosk_pairing", args);
        if (error || !data?.public_id) {
          throw new HttpError(400, "Código inválido ou expirado.");
        }
        publicId = data.public_id;
      }
      return new Response(JSON.stringify({ paired: true }), {
        status: 201,
        headers: {
          ...corsHeaders(req),
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Set-Cookie":
            `__Host-ponto-terminal=${publicId}.${secret}; Path=/; Max-Age=31536000; Secure; HttpOnly; SameSite=Strict`,
        },
      });
    }
    let device: Awaited<ReturnType<typeof authorizeDevice>>;
    try {
      device = await authorizeDevice(req);
    } catch (cause) {
      // A revoked device may be re-paired, but only after proving possession of
      // its existing credential. Other authorization failures remain ambiguous.
      if (
        body.action !== "status" || !(cause instanceof HttpError) ||
        cause.code !== "INVALID_DEVICE"
      ) throw cause;
      const credentials = readDeviceCredentials(req);
      if (!credentials) throw cause;
      const { data: previous, error } = await client.from("kiosk_devices")
        .select("status,secret_hash").eq("public_id", credentials.publicId)
        .maybeSingle();
      if (error) {
        throw new HttpError(503, "Não foi possível verificar o terminal.");
      }
      if (
        previous?.status === "revoked" &&
        typeof previous.secret_hash === "string"
      ) {
        const supplied = new TextEncoder().encode(
          await digest(credentials.secret),
        );
        const stored = new TextEncoder().encode(previous.secret_hash);
        if (
          supplied.length === stored.length && timingSafeEqual(supplied, stored)
        ) {
          throw new HttpError(
            401,
            "Este terminal foi revogado.",
            "DEVICE_REVOKED",
          );
        }
      }
      throw cause;
    }
    if (body.action === "disconnect") {
      const actor = await authorizeUser(req, device.organizationId, [
        "owner",
        "admin",
      ]);
      const { data, error } = await client.rpc("disconnect_kiosk_device", {
        p_organization_id: device.organizationId,
        p_device_id: device.deviceId,
        p_actor_id: actor.userId,
      });
      if (error?.code === "42501") {
        throw new HttpError(403, "Sem permissão para desconectar o quiosque.");
      }
      if (error) {
        throw new HttpError(503, "Não foi possível desconectar o quiosque.");
      }
      if (data !== true) {
        throw new HttpError(409, "O vínculo deste terminal não foi alterado.");
      }
      return new Response(JSON.stringify({ disconnected: true }), {
        status: 200,
        headers: {
          ...corsHeaders(req),
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
          "Set-Cookie":
            "__Host-ponto-terminal=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict",
        },
      });
    }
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
      client.from("organizations").select(
        "id,nome,slug,domain_slug,display_name,status,timezone",
      ).eq(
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
        organizationName: organization.display_name || organization.nome,
        organizationSlug: organization.slug,
        organizationDomainSlug: organization.domain_slug,
        timezone: zone,
        serverTime: new Date().toISOString(),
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
    if (body.action === "history") {
      // The device credential fixes both scopes. Never trust tenant or company IDs from the browser.
      const now = new Date();
      const start = new Date(now.getTime() - 48 * 3_600_000).toISOString();
      const day = workdayKey(now.toISOString(), zone, 0);
      const rows: Array<
        { employee_id: string; timestamp: string; type: string }
      > = [];
      const pageSize = 500;
      const maxRows = 5000;
      for (let offset = 0; offset <= maxRows; offset += pageSize) {
        const { data, error } = await client.from("punches")
          .select("employee_id,timestamp,type")
          .eq("organization_id", device.organizationId)
          .eq("empresa_id", device.companyId)
          .eq("status", "ATIVO")
          .gte("timestamp", start).lte("timestamp", now.toISOString())
          .order("timestamp").order("id").range(offset, offset + pageSize - 1);
        if (error || !data) {
          throw new HttpError(
            503,
            "Não foi possível consultar o histórico de hoje.",
          );
        }
        if (offset === maxRows && data.length) {
          throw new HttpError(
            503,
            "Há muitas marcações para exibir no quiosque. Consulte o painel da empresa.",
          );
        }
        rows.push(
          ...data.filter((item) => workdayKey(item.timestamp, zone, 0) === day),
        );
        if (data.length < pageSize) break;
      }
      const ids = [...new Set(rows.map((item) => item.employee_id))];
      const names = new Map<string, string>();
      for (let index = 0; index < ids.length; index += 100) {
        const { data, error } = await client.from("employees").select("id,nome")
          .eq("organization_id", device.organizationId).eq(
            "empresa_id",
            device.companyId,
          )
          .in("id", ids.slice(index, index + 100));
        if (error || !data) {
          throw new HttpError(
            503,
            "Não foi possível consultar o histórico de hoje.",
          );
        }
        for (const item of data) names.set(item.id, item.nome);
      }
      return json(req, {
        items: rows.flatMap((item) => {
          const name = names.get(item.employee_id);
          return name
            ? [{ name, timestamp: item.timestamp, type: item.type }]
            : [];
        }),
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
    const day = workdayKey(new Date().toISOString(), zone, 0);
    const items = (punches || []).filter((punch) =>
      workdayKey(punch.timestamp, zone, 0) === day
    );
    return json(req, {
      items,
      nextType: items.length % 2 === 0 ? "ENTRADA" : "SAIDA",
    });
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
