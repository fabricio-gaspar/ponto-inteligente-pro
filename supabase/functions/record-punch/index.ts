import { z } from "npm:zod@4.6.6";
import { requirePaidFeature } from "../_shared/paid-access.ts";
import {
  authorizeDevice,
  authorizeUser,
  hasDeviceCredentials,
  serviceClient,
} from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";

interface PunchRequest {
  action?: "record";
  organizationId: string;
  employeeId: string;
  type: "ENTRADA" | "SAIDA" | "INICIO_INTERVALO" | "FIM_INTERVALO" | "AUTO";
  capturedAt?: string;
  source?: "web" | "kiosk" | "offline";
  latitude?: number;
  longitude?: number;
  idempotencyKey: string;
  biometricSessionId?: string;
}

interface CancelPunchRequest {
  action: "cancel";
  organizationId: string;
  punchId: string;
  reason: string;
}

async function hmacHex(value: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(value),
  );
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function distanceMeters(
  firstLat: number,
  firstLng: number,
  secondLat: number,
  secondLng: number,
): number {
  const radians = (value: number) => value * Math.PI / 180;
  const earthRadius = 6_371_000;
  const deltaLat = radians(secondLat - firstLat);
  const deltaLng = radians(secondLng - firstLng);
  const a = Math.sin(deltaLat / 2) ** 2 +
    Math.cos(radians(firstLat)) * Math.cos(radians(secondLat)) *
      Math.sin(deltaLng / 2) ** 2;
  return earthRadius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  try {
    requirePost(req);
    const recordSchema = z.object({
      action: z.literal("record").optional(),
      organizationId: z.guid(),
      employeeId: z.guid(),
      type: z.enum([
        "ENTRADA",
        "SAIDA",
        "INICIO_INTERVALO",
        "FIM_INTERVALO",
        "AUTO",
      ]),
      capturedAt: z.string().max(64).optional(),
      source: z.enum(["web", "kiosk", "offline"]).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      idempotencyKey: z.string().min(16).max(128),
      biometricSessionId: z.guid().optional(),
    });
    const parsed = z.union([
      recordSchema,
      z.object({
        action: z.literal("cancel"),
        organizationId: z.guid(),
        punchId: z.guid(),
        reason: z.string().trim().min(1).max(2000),
      }),
    ]).safeParse(await req.json());
    if (!parsed.success) {
      throw new HttpError(
        400,
        "Confira os dados da marcação.",
        "VALIDATION_ERROR",
      );
    }
    const body = parsed.data as PunchRequest | CancelPunchRequest;
    if (body.action === "cancel") {
      if (!body.organizationId || !body.punchId || !body.reason) {
        throw new HttpError(400, "Batida e justificativa são obrigatórias.");
      }
      const access = await authorizeUser(req, body.organizationId, [
        "owner",
        "admin",
        "manager",
      ]);
      const supabase = serviceClient();
      const { data: punch, error } = await supabase.rpc("cancel_punch_secure", {
        p_organization_id: body.organizationId,
        p_punch_id: body.punchId,
        p_reason: body.reason,
        p_cancelled_by: access.userId,
      });
      if (error || !punch) {
        throw new HttpError(
          409,
          error?.message || "Não foi possível cancelar a batida.",
        );
      }
      return json(req, { punch });
    }

    if (
      !body.organizationId || !body.employeeId || !body.type ||
      !body.idempotencyKey
    ) {
      throw new HttpError(400, "Dados obrigatórios da batida não informados.");
    }

    let deviceId: string | null = null;
    let deviceCompanyId: string | null = null;
    if (hasDeviceCredentials(req)) {
      const device = await authorizeDevice(req, body.organizationId);
      deviceId = device.deviceId;
      deviceCompanyId = device.companyId;
    } else {
      await authorizeUser(req, body.organizationId, [
        "owner",
        "admin",
        "manager",
        "operator",
      ]);
    }

    if (deviceId || body.source === "kiosk" || body.source === "offline") {
      await requirePaidFeature(body.organizationId, "kiosk");
    }
    if (body.biometricSessionId) {
      await requirePaidFeature(body.organizationId, "biometria");
    }
    const supabase = serviceClient();
    const { data: employee, error: employeeError } = await supabase
      .from("employees")
      .select("id, empresa_id, organization_id, ativo")
      .eq("id", body.employeeId)
      .eq("organization_id", body.organizationId)
      .eq("ativo", true)
      .maybeSingle();
    if (employeeError || !employee) {
      throw new HttpError(404, "Funcionário não encontrado ou inativo.");
    }
    if (deviceCompanyId && employee.empresa_id !== deviceCompanyId) {
      throw new HttpError(
        403,
        "Este terminal não está autorizado para o estabelecimento do funcionário.",
        "DEVICE_COMPANY_MISMATCH",
      );
    }

    const { data: company, error: configError } = await supabase.from(
      "companies",
    )
      .select("rep_config").eq("id", employee.empresa_id)
      .eq("organization_id", body.organizationId).single();
    if (configError || !company) {
      throw new HttpError(503, "Configuração da empresa indisponível.");
    }
    const repConfig = (company.rep_config || {}) as Record<string, unknown>;
    const signingSecret = Deno.env.get("RECEIPT_SIGNING_SECRET");
    if (!signingSecret || signingSecret.length < 32) {
      throw new HttpError(
        500,
        "Assinatura de comprovante não configurada.",
        "SERVER_CONFIG",
      );
    }

    const capturedAt = body.capturedAt ? new Date(body.capturedAt) : new Date();
    if (Number.isNaN(capturedAt.getTime())) {
      throw new HttpError(400, "Data e hora da batida inválidas.");
    }
    if (body.type === "AUTO") {
      if (!deviceId || body.source !== "kiosk") {
        throw new HttpError(
          403,
          "Registro automático permitido apenas em terminal autorizado.",
        );
      }
      if (Math.abs(Date.now() - capturedAt.getTime()) > 300_000) {
        const { data: prior, error: priorError } = await supabase.from(
          "punches",
        ).select("id")
          .eq("organization_id", body.organizationId).eq(
            "employee_id",
            body.employeeId,
          )
          .eq("device_id", deviceId).eq("idempotency_key", body.idempotencyKey)
          .eq("timestamp", capturedAt.toISOString()).maybeSingle();
        if (priorError) {
          throw new HttpError(
            503,
            "Não foi possível conferir o registro anterior.",
          );
        }
        if (!prior) {
          throw new HttpError(
            422,
            "Captura expirada; inicie uma nova marcação.",
            "STALE_TERMINAL_CAPTURE",
          );
        }
      }
    }
    const maximumOfflineAgeHours = Number(repConfig.maxOfflineAgeHours || 72);
    const ageMilliseconds = Date.now() - capturedAt.getTime();
    if (
      ageMilliseconds < -5 * 60_000 ||
      ageMilliseconds > maximumOfflineAgeHours * 3_600_000
    ) {
      throw new HttpError(
        422,
        "Horário fora da janela permitida para sincronização.",
      );
    }
    const hasCoordinates = Number.isFinite(body.latitude) &&
      Number.isFinite(body.longitude);
    if (repConfig.exigirLocalizacao === true && !hasCoordinates) {
      throw new HttpError(
        422,
        "Localização obrigatória para este estabelecimento.",
        "LOCATION_REQUIRED",
      );
    }
    if (repConfig.validarPerimetro === true) {
      const targetLat = Number(repConfig.geofenceLatitude);
      const targetLng = Number(repConfig.geofenceLongitude);
      const allowedRadius = Number(repConfig.raioPermitido || 100);
      if (
        !hasCoordinates || !Number.isFinite(targetLat) ||
        !Number.isFinite(targetLng) || !Number.isFinite(allowedRadius)
      ) {
        throw new HttpError(
          503,
          "Perímetro do estabelecimento não configurado.",
          "GEOFENCE_CONFIG",
        );
      }
      const distance = distanceMeters(
        body.latitude!,
        body.longitude!,
        targetLat,
        targetLng,
      );
      if (distance > allowedRadius) {
        throw new HttpError(
          403,
          "Marcação fora do local autorizado.",
          "OUTSIDE_GEOFENCE",
        );
      }
    }

    const commonArgs = {
      p_organization_id: body.organizationId,
      p_employee_id: body.employeeId,
      p_timestamp: capturedAt.toISOString(),
      p_device_id: deviceId,
      p_lat: body.latitude ?? null,
      p_lng: body.longitude ?? null,
      p_idempotency_key: body.idempotencyKey,
      p_biometric_session_id: body.biometricSessionId ?? null,
    };
    const { data: punch, error: punchError } = body.type === "AUTO"
      ? await supabase.rpc("record_terminal_punch", commonArgs)
      : await supabase.rpc("record_verified_punch", {
        ...commonArgs,
        p_type: body.type,
        p_source: body.source || (deviceId ? "kiosk" : "web"),
      });
    if (punchError?.code === "PB401") {
      throw new HttpError(403, punchError.message, "BIOMETRICS_REQUIRED");
    }
    if (punchError?.code === "PB403") {
      throw new HttpError(403, punchError.message, "INVALID_BIOMETRIC_PROOF");
    }
    if (punchError || !punch) {
      throw new HttpError(
        409,
        punchError?.message || "Não foi possível registrar a batida.",
      );
    }

    const receiptPayload = {
      punchId: punch.id,
      organizationId: punch.organization_id,
      companyId: punch.empresa_id,
      employeeId: punch.employee_id,
      timestamp: punch.timestamp,
      receivedAt: punch.received_at,
      type: punch.type,
      nsr: punch.nsr,
      hash: punch.hash,
    };
    const serialized = JSON.stringify(receiptPayload);
    const signature = await hmacHex(serialized, signingSecret);
    const payloadHash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(serialized),
    ).then((digest) =>
      [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, "0")).join("")
    );
    const receiptNumber = `${punch.empresa_id}-${
      String(punch.nsr).padStart(12, "0")
    }`;

    const { error: receiptError } = await supabase
      .from("punch_receipts")
      .upsert({
        organization_id: body.organizationId,
        punch_id: punch.id,
        receipt_number: receiptNumber,
        payload: receiptPayload,
        payload_hash: payloadHash,
        server_signature: signature,
      }, { onConflict: "punch_id", ignoreDuplicates: true });
    if (receiptError) {
      throw new HttpError(
        500,
        "Batida criada, mas o comprovante não pôde ser emitido.",
      );
    }

    return json(req, {
      punch: receiptPayload,
      receipt: {
        number: receiptNumber,
        payloadHash,
        signature,
      },
    }, 201);
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
