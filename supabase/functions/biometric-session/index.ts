import { z } from 'npm:zod@4.6.6';
import { requirePaidFeature } from "../_shared/paid-access.ts";
import { biometricThresholds } from "../_shared/biometric-policy.ts";
import { comparisonTarget } from "./reference-image.ts";
import {
  CompareFacesCommand,
  CreateFaceLivenessSessionCommand,
  GetFaceLivenessSessionResultsCommand,
  RekognitionClient,
} from "npm:@aws-sdk/client-rekognition@3.974.0";
import { AssumeRoleCommand, STSClient } from "npm:@aws-sdk/client-sts@3.974.0";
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

interface BiometricRequest {
  action: "create" | "result";
  organizationId: string;
  employeeId?: string;
  sessionId?: string;
}

function awsConfig() {
  const region = Deno.env.get("AWS_REGION");
  const accessKeyId = Deno.env.get("AWS_ACCESS_KEY_ID");
  const secretAccessKey = Deno.env.get("AWS_SECRET_ACCESS_KEY");
  if (!region || !accessKeyId || !secretAccessKey) {
    throw new HttpError(
      503,
      "Provedor de vivacidade não configurado.",
      "BIOMETRIC_PROVIDER_UNAVAILABLE",
    );
  }
  return {
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
      ...(Deno.env.get("AWS_SESSION_TOKEN")
        ? { sessionToken: Deno.env.get("AWS_SESSION_TOKEN")! }
        : {}),
    },
  };
}

function decodeBase64Photo(photo: string): Uint8Array {
  const base64 = photo.includes(",") ? photo.split(",").pop()! : photo;
  const binary = atob(base64.replace(/\s/g, ""));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function proofHash(values: unknown[]): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(values)),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  try {
    requirePost(req);
    const parsed = z.object({
      action: z.enum(['create', 'result']), organizationId: z.guid(),
      employeeId: z.guid().optional(), sessionId: z.guid().optional(),
    }).safeParse(await req.json());
    if (!parsed.success) throw new HttpError(400, 'Confira os dados da sessão biométrica.', 'VALIDATION_ERROR');
    const body = parsed.data;
    if (!body.organizationId || !body.action) {
      throw new HttpError(400, "Organização e ação são obrigatórias.");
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

    await requirePaidFeature(body.organizationId, "biometria");
    const supabase = serviceClient();
    const config = awsConfig();
    const rekognition = new RekognitionClient(config);

    if (body.action === "create") {
      if (!body.employeeId) {
        throw new HttpError(400, "Funcionário obrigatório.");
      }

      const { data: employee, error: employeeError } = await supabase
        .from("employees")
        .select(
          "id, organization_id, empresa_id, ativo, facial_enabled, foto_base64",
        )
        .eq("id", body.employeeId)
        .eq("organization_id", body.organizationId)
        .eq("ativo", true)
        .maybeSingle();
      if (
        employeeError || !employee || !employee.facial_enabled ||
        !employee.foto_base64
      ) {
        throw new HttpError(
          422,
          "Funcionário sem biometria ativa ou foto de referência.",
        );
      }
      if (deviceCompanyId && employee.empresa_id !== deviceCompanyId) {
        throw new HttpError(
          403,
          "Este terminal não está autorizado para o estabelecimento do funcionário.",
          "DEVICE_COMPANY_MISMATCH",
        );
      }

      const { data: consent } = await supabase
        .from("biometric_consents")
        .select("id")
        .eq("organization_id", body.organizationId)
        .eq("employee_id", body.employeeId)
        .eq("versao_termo", "2.0")
        .order("data_aceite", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!consent) {
        throw new HttpError(
          422,
          "Consentimento ou base legal biométrica não registrado.",
          "BIOMETRIC_GOVERNANCE_REQUIRED",
        );
      }

      const liveness = await rekognition.send(
        new CreateFaceLivenessSessionCommand({
          Settings: {
            AuditImagesLimit: 0,
            OutputConfig: Deno.env.get("AWS_LIVENESS_AUDIT_BUCKET")
              ? {
                S3Bucket: Deno.env.get("AWS_LIVENESS_AUDIT_BUCKET"),
                S3KeyPrefix: `${body.organizationId}/${body.employeeId}`,
              }
              : undefined,
          },
        }),
      );
      if (!liveness.SessionId) {
        throw new HttpError(
          502,
          "O provedor não criou a sessão de vivacidade.",
        );
      }

      const expiresAt = new Date(Date.now() + 3 * 60_000);
      const { data: session, error: sessionError } = await supabase
        .from("biometric_sessions")
        .insert({
          organization_id: body.organizationId,
          employee_id: body.employeeId,
          device_id: deviceId,
          provider: "aws_rekognition",
          provider_session_id: liveness.SessionId,
          status: "created",
          expires_at: expiresAt.toISOString(),
        })
        .select("id")
        .single();
      if (sessionError || !session) {
        throw new HttpError(
          500,
          "Não foi possível persistir a sessão biométrica.",
        );
      }

      const roleArn = Deno.env.get("AWS_LIVENESS_CLIENT_ROLE_ARN");
      if (!roleArn) {
        throw new HttpError(
          503,
          "Papel temporário do cliente não configurado.",
          "BIOMETRIC_PROVIDER_UNAVAILABLE",
        );
      }
      const sts = new STSClient(config);
      const assumed = await sts.send(
        new AssumeRoleCommand({
          RoleArn: roleArn,
          RoleSessionName: `ponto-liveness-${session.id.slice(0, 8)}`,
          DurationSeconds: 900,
        }),
      );
      if (
        !assumed.Credentials?.AccessKeyId ||
        !assumed.Credentials.SecretAccessKey ||
        !assumed.Credentials.SessionToken
      ) {
        throw new HttpError(
          502,
          "Não foi possível emitir credenciais temporárias.",
        );
      }

      return json(req, {
        sessionId: session.id,
        providerSessionId: liveness.SessionId,
        region: config.region,
        expiresAt: expiresAt.toISOString(),
        credentials: {
          accessKeyId: assumed.Credentials.AccessKeyId,
          secretAccessKey: assumed.Credentials.SecretAccessKey,
          sessionToken: assumed.Credentials.SessionToken,
          expiration: assumed.Credentials.Expiration?.toISOString(),
        },
      }, 201);
    }

    if (!body.sessionId) throw new HttpError(400, "Sessão obrigatória.");
    const { data: session, error: sessionError } = await supabase
      .from("biometric_sessions")
      .select(
        "id, employee_id, organization_id, device_id, provider_session_id, status, expires_at",
      )
      .eq("id", body.sessionId)
      .eq("organization_id", body.organizationId)
      .maybeSingle();
    if (sessionError || !session || session.status !== "created") {
      throw new HttpError(409, "Sessão biométrica inválida ou já processada.");
    }
    if (session.device_id !== deviceId) {
      throw new HttpError(403, "Terminal diferente do início da sessão.");
    }
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      await supabase.from("biometric_sessions")
        .update({ status: "expired" }).eq("id", session.id).eq(
          "status",
          "created",
        );
      throw new HttpError(410, "Sessão biométrica expirada.");
    }

    const { data: employee } = await supabase
      .from("employees")
      .select("foto_base64, empresa_id")
      .eq("ativo", true)
      .eq("facial_enabled", true)
      .eq("id", session.employee_id)
      .eq("organization_id", body.organizationId)
      .maybeSingle();
    if (!employee?.foto_base64) {
      throw new HttpError(422, "Foto de referência indisponível.");
    }
    const { data: company, error: configError } = await supabase
      .from("companies")
      .select("rep_config")
      .eq("id", employee.empresa_id)
      .eq("organization_id", body.organizationId)
      .maybeSingle();
    if (configError || !company) {
      throw new HttpError(503, "Configuração da empresa indisponível.");
    }
    if (deviceCompanyId && deviceCompanyId !== employee.empresa_id) {
      throw new HttpError(403, "Terminal de outro estabelecimento.");
    }
    const { data: currentConsent, error: consentError } = await supabase.from('biometric_consents')
      .select('id').eq('organization_id', body.organizationId).eq('employee_id', session.employee_id)
      .eq('versao_termo', '2.0').limit(1).maybeSingle();
    if (consentError || !currentConsent) throw new HttpError(403, 'Consentimento biométrico indisponível.');
    const result = await rekognition.send(
      new GetFaceLivenessSessionResultsCommand({
        SessionId: session.provider_session_id,
      }),
    );
    const target = comparisonTarget(result.ReferenceImage);
    if (result.Status !== "SUCCEEDED" || !target) {
      await supabase.from("biometric_sessions")
        .update({ status: "failed", verified_at: new Date().toISOString() })
        .eq("id", session.id).eq("status", "created");
      throw new HttpError(
        422,
        "Prova de vivacidade não aprovada.",
        "LIVENESS_FAILED",
      );
    }

    const repConfig = (company.rep_config || {}) as Record<string, unknown>;
    const {
      livenessMinConfidence: minimumLiveness,
      faceMatchThreshold: minimumMatch,
    } = biometricThresholds(repConfig);

    const comparison = await rekognition.send(
      new CompareFacesCommand({
        SourceImage: { Bytes: decodeBase64Photo(employee.foto_base64) },
        TargetImage: target,
        SimilarityThreshold: minimumMatch,
        QualityFilter: "AUTO",
      }),
    );
    const faceConfidence = Math.max(
      0,
      ...(comparison.FaceMatches || []).map((match) => match.Similarity || 0),
    );
    const livenessConfidence = result.Confidence || 0;
    const passed = livenessConfidence >= minimumLiveness &&
      faceConfidence >= minimumMatch;
    const verifiedAt = new Date().toISOString();
    const hash = await proofHash([
      session.provider_session_id,
      body.organizationId,
      session.employee_id,
      livenessConfidence,
      faceConfidence,
      passed,
      verifiedAt,
    ]);

    const { data: verified, error: verificationError } = await supabase.from(
      "biometric_sessions",
    ).update({
      status: passed ? "passed" : "failed",
      confidence: faceConfidence / 100,
      liveness_score: livenessConfidence / 100,
      proof_hash: hash,
      verified_at: verifiedAt,
    }).eq("id", session.id).eq("status", "created")
      .gt("expires_at", verifiedAt).select("id").maybeSingle();
    if (verificationError) {
      throw new HttpError(500, "Falha ao gravar a verificação.");
    }
    if (!verified) {
      throw new HttpError(409, "Sessão expirada ou já processada.");
    }

    return json(req, {
      passed,
      sessionId: session.id,
      livenessConfidence,
      faceConfidence,
    });
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
