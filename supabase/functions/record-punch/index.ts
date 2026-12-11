import { requirePaidFeature } from "../_shared/paid-access.ts";
import {
  authorizeDevice,
  authorizeUser,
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
  type: "ENTRADA" | "SAIDA" | "INICIO_INTERVALO" | "FIM_INTERVALO";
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

function localMinutes(timestamp: Date, timezone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(timestamp)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
  return Number(parts.hour) * 60 + Number(parts.minute);
}

function parseClock(value: unknown, fallback: number): number {
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) {
    return fallback;
  }
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function isInsideWindow(value: number, start: number, end: number): boolean {
  if (start <= end) return value >= start && value <= end;
  return value >= start || value <= end;
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  try {
    requirePost(req);
    const body = await req.json() as PunchRequest | CancelPunchRequest;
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
    if (req.headers.has("x-device-id")) {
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

    if (deviceId || body.source === "kiosk" || body.source === "offline") await requirePaidFeature(body.organizationId, "kiosk");
    if (body.biometricSessionId) await requirePaidFeature(body.organizationId, "biometria");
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

    const [{ data: company }, { data: organization }] = await Promise.all([
      supabase
        .from("companies")
        .select("rep_config")
        .eq("id", employee.empresa_id)
        .eq("organization_id", body.organizationId)
        .maybeSingle(),
      supabase
        .from("organizations")
        .select("timezone")
        .eq("id", body.organizationId)
        .maybeSingle(),
    ]);
    const repConfig = (company?.rep_config || {}) as Record<string, unknown>;
    const biometricsRequired = repConfig.biometriaObrigatoria === true ||
      repConfig.validacaoBiometrica === true;

    let biometricProof: Record<string, unknown> | null = null;
    if (body.biometricSessionId) {
      const { data: session, error: sessionError } = await supabase
        .from("biometric_sessions")
        .select(
          "id, provider, provider_session_id, status, confidence, liveness_score, proof_hash, expires_at, device_id",
        )
        .eq("id", body.biometricSessionId)
        .eq("organization_id", body.organizationId)
        .eq("employee_id", body.employeeId)
        .maybeSingle();
      if (
        sessionError || !session || session.status !== "passed" ||
        new Date(session.expires_at).getTime() <= Date.now() ||
        (deviceId && session.device_id && session.device_id !== deviceId)
      ) {
        throw new HttpError(
          403,
          "Comprovação biométrica inválida ou expirada.",
          "INVALID_BIOMETRIC_PROOF",
        );
      }
      biometricProof = {
        sessionId: session.id,
        provider: session.provider,
        providerSessionId: session.provider_session_id,
        confidence: session.confidence,
        livenessScore: session.liveness_score,
        proofHash: session.proof_hash,
      };
    } else if (biometricsRequired) {
      throw new HttpError(
        403,
        "A empresa exige validação biométrica.",
        "BIOMETRICS_REQUIRED",
      );
    }

    const capturedAt = body.capturedAt ? new Date(body.capturedAt) : new Date();
    if (Number.isNaN(capturedAt.getTime())) {
      throw new HttpError(400, "Data e hora da batida inválidas.");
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
    const timezone = organization?.timezone || "America/Sao_Paulo";
    const startMinutes = parseClock(repConfig.horarioInicio, 0);
    const endMinutes = parseClock(repConfig.horarioFim, 23 * 60 + 59);
    if (
      !isInsideWindow(
        localMinutes(capturedAt, timezone),
        startMinutes,
        endMinutes,
      )
    ) {
      throw new HttpError(
        422,
        "Marcação fora da janela operacional configurada.",
        "OUTSIDE_OPERATION_WINDOW",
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

    const { data: punch, error: punchError } = await supabase.rpc(
      "record_punch_secure",
      {
        p_organization_id: body.organizationId,
        p_employee_id: body.employeeId,
        p_timestamp: capturedAt.toISOString(),
        p_type: body.type,
        p_source: body.source || (deviceId ? "kiosk" : "web"),
        p_device_id: deviceId,
        p_lat: body.latitude ?? null,
        p_lng: body.longitude ?? null,
        p_idempotency_key: body.idempotencyKey,
        p_biometric_proof: biometricProof,
      },
    );
    if (punchError || !punch) {
      throw new HttpError(
        409,
        punchError?.message || "Não foi possível registrar a batida.",
      );
    }

    if (body.biometricSessionId) {
      await supabase
        .from("biometric_sessions")
        .update({ status: "consumed", consumed_at: new Date().toISOString() })
        .eq("id", body.biometricSessionId)
        .eq("status", "passed");
    }

    const signingSecret = Deno.env.get("RECEIPT_SIGNING_SECRET");
    if (!signingSecret || signingSecret.length < 32) {
      throw new HttpError(
        500,
        "Assinatura de comprovante não configurada.",
        "SERVER_CONFIG",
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
