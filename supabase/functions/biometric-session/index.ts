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
import { selectFacialCandidate } from "../_shared/facial-identification.ts";
import {
  decryptFaceVector,
  encryptFaceVector,
  type ReferenceSource,
  sha256String,
  validFaceVector,
} from "../_shared/uniface-templates.ts";

type ChallengeDirection = "nose_left" | "nose_right";

interface UnifaceResult {
  session_id: string;
  passed: boolean;
  minimum_cosine: number;
  minimum_real_probability: number;
  calibration: string;
}

interface IdentityResult {
  session_id: string;
  matches: Array<{ employee_id: string; score: number }>;
}

interface FaceReference {
  source: ReferenceSource;
  vector: number[];
}

async function hasBiometricAuthorization(
  supabase: ReturnType<typeof serviceClient>,
  organizationId: string,
  employeeId: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("biometric_employee_eligible", {
    p_organization_id: organizationId,
    p_employee_id: employeeId,
  });
  if (error) {
    throw new HttpError(
      503,
      "Não foi possível verificar a autorização biométrica.",
    );
  }
  return data === true;
}

async function loadFaceReferences(
  supabase: ReturnType<typeof serviceClient>,
  organizationId: string,
  employees: Array<{ id: string; foto_base64: string }>,
): Promise<Map<string, FaceReference[]>> {
  const result = new Map<string, FaceReference[]>();
  const secret = Deno.env.get("UNIFACE_TEMPLATE_KEY") || "";
  if (!/^[0-9a-f]{64}$/i.test(secret) || !employees.length) return result;
  const digests = new Map(
    await Promise.all(
      employees.map(async (employee) =>
        [employee.id, await sha256String(employee.foto_base64)] as const
      ),
    ),
  );
  for (let offset = 0; offset < employees.length; offset += 100) {
    const ids = employees.slice(offset, offset + 100).map((employee) =>
      employee.id
    );
    const { data, error } = await supabase.from("uniface_face_references")
      .select("employee_id,reference_digest,encrypted_vector,source")
      .eq("organization_id", organizationId).in("employee_id", ids);
    if (error) {
      console.warn("Referências faciais adicionais indisponíveis.");
      return new Map();
    }
    for (const row of data || []) {
      if (
        row.reference_digest !== digests.get(row.employee_id) ||
        !["admin", "punch"].includes(row.source) ||
        typeof row.encrypted_vector !== "string"
      ) continue;
      const source = row.source as ReferenceSource;
      try {
        const vector = await decryptFaceVector(row.encrypted_vector, secret, {
          organizationId,
          employeeId: row.employee_id,
          referenceDigest: row.reference_digest,
          source,
        });
        const existing = result.get(row.employee_id) || [];
        if (existing.length < 5) {
          result.set(row.employee_id, [...existing, { source, vector }]);
        }
      } catch {
        console.warn("Uma referência facial protegida não pôde ser utilizada.");
      }
    }
  }
  return result;
}

function unifaceConfig() {
  const internalUrl = Deno.env.get("UNIFACE_INTERNAL_URL")?.replace(/\/$/, "");
  const token = Deno.env.get("UNIFACE_INTERNAL_TOKEN") || "";
  if (!internalUrl || !token || token.length < 32) {
    throw new HttpError(
      503,
      "Provedor UniFace não configurado.",
      "BIOMETRIC_PROVIDER_UNAVAILABLE",
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(internalUrl);
  } catch {
    throw new HttpError(
      503,
      "Endereço interno do UniFace inválido.",
      "BIOMETRIC_PROVIDER_UNAVAILABLE",
    );
  }
  if (
    parsed.protocol !== "http:" ||
    !["uniface", "127.0.0.1", "localhost"].includes(parsed.hostname)
  ) {
    throw new HttpError(
      503,
      "Endereço interno do UniFace não permitido.",
      "BIOMETRIC_PROVIDER_UNAVAILABLE",
    );
  }
  return { url: internalUrl, token };
}

function randomDirection(): ChallengeDirection {
  const bytes = new Uint8Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0] % 2 === 0 ? "nose_left" : "nose_right";
}

function validFrames(value: unknown): value is [string, string, string] {
  return Array.isArray(value) && value.length === 3 &&
    value.every((frame) =>
      typeof frame === "string" &&
      frame.startsWith("data:image/jpeg;base64,") &&
      frame.length <= 360_000
    );
}

function validFrame(value: unknown): value is string {
  return typeof value === "string" &&
    value.startsWith("data:image/jpeg;base64,") &&
    value.length <= 360_000;
}

function boundedScore(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 &&
      value <= 1
    ? value
    : null;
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

async function markFailed(
  supabase: ReturnType<typeof serviceClient>,
  sessionId: string,
  confidence: number | null = null,
  livenessScore: number | null = null,
) {
  await supabase
    .from("biometric_sessions")
    .update({
      status: "failed",
      confidence,
      liveness_score: livenessScore,
      verified_at: new Date().toISOString(),
    })
    .eq("id", sessionId)
    .eq("status", "created");
}

async function callUniFace(
  payload: Record<string, unknown>,
): Promise<{ status: number; body: UnifaceResult | null }> {
  const config = unifaceConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(`${config.url}/verify`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null) as
      | UnifaceResult
      | null;
    return { status: response.status, body };
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") {
      throw new HttpError(
        504,
        "O provedor UniFace excedeu o tempo de resposta.",
        "BIOMETRIC_PROVIDER_TIMEOUT",
      );
    }
    throw new HttpError(
      503,
      "O provedor UniFace está indisponível.",
      "BIOMETRIC_PROVIDER_UNAVAILABLE",
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function callUniFaceIdentify(
  payload: Record<string, unknown>,
): Promise<IdentityResult> {
  const config = unifaceConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(`${config.url}/identify`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (response.status === 422) {
      throw new HttpError(
        422,
        "Não foi possível identificar o rosto. Verifique a câmera e a foto cadastrada.",
        "FACE_IDENTIFICATION_FAILED",
      );
    }
    if (!response.ok) {
      throw new HttpError(
        503,
        "O reconhecimento facial está indisponível no momento.",
        "BIOMETRIC_PROVIDER_UNAVAILABLE",
      );
    }
    return await response.json() as IdentityResult;
  } catch (cause) {
    if (cause instanceof HttpError) throw cause;
    if (cause instanceof DOMException && cause.name === "AbortError") {
      throw new HttpError(
        504,
        "O reconhecimento facial excedeu o tempo de resposta.",
        "BIOMETRIC_PROVIDER_TIMEOUT",
      );
    }
    throw new HttpError(
      503,
      "O reconhecimento facial está indisponível no momento.",
      "BIOMETRIC_PROVIDER_UNAVAILABLE",
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function callUniFaceTemplate(frame: string): Promise<number[] | null> {
  const config = unifaceConfig();
  const sessionId = crypto.randomUUID();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch(`${config.url}/template`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ session_id: sessionId, frame }),
      signal: controller.signal,
    });
    if (response.status === 422) {
      throw new HttpError(
        422,
        "Não foi possível capturar um rosto com clareza.",
        "INVALID_BIOMETRIC_CAPTURE",
      );
    }
    if (!response.ok) {
      throw new HttpError(503, "O reconhecimento facial está indisponível.");
    }
    const body = await response.json() as {
      session_id?: unknown;
      passed?: unknown;
      vector?: unknown;
    };
    if (body.session_id !== sessionId || typeof body.passed !== "boolean") {
      throw new HttpError(422, "Resposta biométrica inválida.");
    }
    if (!body.passed) return null;
    if (!validFaceVector(body.vector)) {
      throw new HttpError(422, "Referência facial inválida.");
    }
    return body.vector;
  } catch (cause) {
    if (cause instanceof HttpError) throw cause;
    throw new HttpError(503, "Não foi possível preparar a referência facial.");
  } finally {
    clearTimeout(timeout);
  }
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  try {
    requirePost(req);
    const parsed = z.object({
      action: z.enum(["create", "result", "identify", "enroll", "learn"]),
      organizationId: z.guid(),
      employeeId: z.guid().optional(),
      sessionId: z.guid().optional(),
      companyId: z.guid().optional(),
      frame: z.unknown().optional(),
      frames: z.unknown().optional(),
    }).safeParse(await req.json());
    if (!parsed.success) {
      throw new HttpError(
        400,
        "Confira os dados da sessão biométrica.",
        "VALIDATION_ERROR",
      );
    }
    const body = parsed.data;
    if (!body.organizationId || !body.action) {
      throw new HttpError(400, "Organização e ação são obrigatórias.");
    }

    let deviceId: string | null = null;
    let deviceCompanyId: string | null = null;
    let adminUserId: string | null = null;
    if (hasDeviceCredentials(req)) {
      if (body.action === "enroll") {
        throw new HttpError(403, "O cadastro exige acesso administrativo.");
      }
      const device = await authorizeDevice(req, body.organizationId);
      deviceId = device.deviceId;
      deviceCompanyId = device.companyId;
    } else {
      const access = await authorizeUser(
        req,
        body.organizationId,
        body.action === "enroll"
          ? ["owner", "admin"]
          : ["owner", "admin", "manager", "operator"],
      );
      if (body.action === "enroll") adminUserId = access.userId;
    }

    await requirePaidFeature(body.organizationId, "biometria");
    const supabase = serviceClient();

    if (body.action === "enroll" || body.action === "learn") {
      if (
        !validFrame(body.frame) ||
        (body.action === "enroll" && !body.employeeId) ||
        (body.action === "learn" && !body.sessionId)
      ) {
        throw new HttpError(400, "Funcionário e imagem são obrigatórios.");
      }
      let employeeId = body.employeeId;
      let captureDigest: string | null = null;
      let recordedReferenceDigest: string | null = null;
      if (body.action === "learn") {
        const { data: consumed } = await supabase.from("biometric_sessions")
          .select(
            "employee_id,device_id,status,provider,confidence,liveness_score,consumed_at,uniface_capture_digest,uniface_reference_digest",
          )
          .eq("id", body.sessionId!).eq("organization_id", body.organizationId)
          .maybeSingle();
        if (
          !consumed || consumed.status !== "consumed" ||
          consumed.provider !== "uniface-4.5.0-passive-v1" ||
          consumed.device_id !== deviceId || !consumed.consumed_at ||
          Date.now() - new Date(consumed.consumed_at).getTime() > 10 * 60_000 ||
          Number(consumed.confidence) < 0.75 ||
          Number(consumed.liveness_score) < 0.95
        ) {
          return json(req, { learned: false });
        }
        captureDigest = await sha256String(body.frame);
        if (captureDigest !== consumed.uniface_capture_digest) {
          return json(req, { learned: false });
        }
        employeeId = consumed.employee_id;
        recordedReferenceDigest = consumed.uniface_reference_digest;
      }

      const { data: employee } = await supabase.from("employees")
        .select("id,empresa_id,foto_base64,facial_enabled,ativo")
        .eq("id", employeeId!).eq("organization_id", body.organizationId)
        .eq("ativo", true).eq("facial_enabled", true).maybeSingle();
      if (
        !employee?.foto_base64 ||
        (deviceCompanyId && employee.empresa_id !== deviceCompanyId)
      ) {
        throw new HttpError(
          422,
          "Funcionário sem biometria ativa neste estabelecimento.",
        );
      }
      if (
        !await hasBiometricAuthorization(
          supabase,
          body.organizationId,
          employee.id,
        )
      ) {
        throw new HttpError(422, "Biometria não habilitada pelo responsável.");
      }

      const referenceDigest = await sha256String(employee.foto_base64);
      if (
        body.action === "learn" && referenceDigest !== recordedReferenceDigest
      ) return json(req, { learned: false });
      const secret = Deno.env.get("UNIFACE_TEMPLATE_KEY") || "";
      if (!/^[0-9a-f]{64}$/i.test(secret)) {
        throw new HttpError(
          503,
          "Cadastro facial temporariamente indisponível.",
        );
      }
      const vector = await callUniFaceTemplate(body.frame);
      if (!vector) {
        if (body.action === "learn") return json(req, { learned: false });
        throw new HttpError(
          422,
          "A imagem não passou na validação facial. Tente novamente.",
        );
      }
      const source: ReferenceSource = body.action === "enroll"
        ? "admin"
        : "punch";
      const encrypted = await encryptFaceVector(vector, secret, {
        organizationId: body.organizationId,
        employeeId: employee.id,
        referenceDigest,
        source,
      });
      const { data: saved, error } = await supabase.rpc(
        "store_uniface_face_reference",
        {
          p_organization_id: body.organizationId,
          p_employee_id: employee.id,
          p_reference_digest: referenceDigest,
          p_encrypted_vector: encrypted,
          p_source: source,
          p_session_id: body.action === "learn" ? body.sessionId : null,
          p_capture_digest: captureDigest,
          p_admin_id: source === "admin" ? adminUserId : null,
        },
      );
      if (error || !saved) {
        throw new HttpError(
          409,
          "Não foi possível guardar a referência facial.",
        );
      }
      return json(
        req,
        body.action === "enroll" ? { enrolled: true } : { learned: true },
      );
    }

    if (body.action === "identify") {
      if (!body.companyId || !validFrame(body.frame)) {
        throw new HttpError(400, "Estabelecimento e imagem são obrigatórios.");
      }
      if (deviceCompanyId && deviceCompanyId !== body.companyId) {
        throw new HttpError(
          403,
          "Terminal de outro estabelecimento.",
          "DEVICE_COMPANY_MISMATCH",
        );
      }
      const { data: company, error: companyError } = await supabase
        .from("companies")
        .select("id, rep_config")
        .eq("id", body.companyId)
        .eq("organization_id", body.organizationId)
        .eq("ativo", true)
        .maybeSingle();
      if (companyError || !company) {
        throw new HttpError(403, "Estabelecimento indisponível.");
      }
      const config = (company.rep_config || {}) as Record<string, unknown>;
      if (config.exigirMatriculaQuiosque !== false) {
        throw new HttpError(
          403,
          "Identificação sem matrícula não habilitada neste estabelecimento.",
        );
      }

      const employees: Array<
        { id: string; nome: string; empresa_id: string; foto_base64: string }
      > = [];
      const pageSize = 100;
      const maxEmployees = 500;
      for (let offset = 0; offset <= maxEmployees; offset += pageSize) {
        const { data, error } = await supabase
          .from("employees")
          .select("id,nome,empresa_id,foto_base64")
          .eq("organization_id", body.organizationId)
          .eq("empresa_id", body.companyId)
          .eq("ativo", true)
          .eq("facial_enabled", true)
          .not("foto_base64", "is", null)
          .order("id")
          .range(offset, offset + pageSize - 1);
        if (error) {
          throw new HttpError(
            500,
            "Não foi possível consultar os cadastros biométricos.",
          );
        }
        if (offset === maxEmployees && (data || []).length) {
          throw new HttpError(
            503,
            "O estabelecimento excede a capacidade atual de identificação facial.",
          );
        }
        const rows = (data || []) as typeof employees;
        for (let i = 0; i < rows.length; i += 20) {
          const batch = rows.slice(i, i + 20);
          const allowed = await Promise.all(
            batch.map((row) =>
              hasBiometricAuthorization(supabase, body.organizationId, row.id)
            ),
          );
          employees.push(...batch.filter((_, index) => allowed[index]));
        }
        if ((data || []).length < pageSize) break;
      }
      if (!employees.length) {
        throw new HttpError(
          422,
          "Não há funcionários com biometria habilitada neste estabelecimento.",
          "NO_BIOMETRIC_ENROLLMENT",
        );
      }

      const references = await loadFaceReferences(
        supabase,
        body.organizationId,
        employees,
      );

      const sessionId = crypto.randomUUID();
      const batches: Array<typeof employees> = [];
      let batch: typeof employees = [];
      let estimatedSize = body.frame.length + 200;
      for (const employee of employees) {
        const size = employee.foto_base64.length + 160 +
          JSON.stringify(
            (references.get(employee.id) || []).map((item) => item.vector),
          ).length;
        if (size + body.frame.length > 2_650_000) {
          throw new HttpError(
            422,
            "Há uma foto biométrica cadastrada acima do tamanho permitido.",
          );
        }
        if (batch.length === 24 || estimatedSize + size > 2_650_000) {
          batches.push(batch);
          batch = [];
          estimatedSize = body.frame.length + 200;
        }
        batch.push(employee);
        estimatedSize += size;
      }
      if (batch.length) batches.push(batch);
      const scores: Array<{ employeeId: string; score: number }> = [];
      for (const group of batches) {
        const result = await callUniFaceIdentify({
          session_id: sessionId,
          frame: body.frame,
          references: group.map((employee) => ({
            employee_id: employee.id,
            reference: employee.foto_base64,
            templates: (references.get(employee.id) || []).map((item) =>
              item.vector
            ),
          })),
        });
        const allowedIds = new Set(group.map((employee) => employee.id));
        if (
          result.session_id !== sessionId || !Array.isArray(result.matches) ||
          result.matches.length !== Math.min(2, group.length) ||
          new Set(result.matches.map((match) => match.employee_id)).size !==
            result.matches.length ||
          result.matches.some((match) =>
            !allowedIds.has(match.employee_id) ||
            typeof match.score !== "number" || !Number.isFinite(match.score)
          )
        ) {
          throw new HttpError(422, "Resposta de identificação inválida.");
        }
        scores.push(
          ...result.matches.map((match) => ({
            employeeId: match.employee_id,
            score: match.score,
          })),
        );
      }
      const configuredScore = Number(config.facialThreshold ?? 0.68);
      const configuredMargin = Number(config.facialMinMargin ?? 0.05);
      const match = selectFacialCandidate(
        scores,
        configuredScore,
        configuredMargin,
      );
      const employee = employees.find((item) => item.id === match?.employeeId);
      if (!employee) {
        throw new HttpError(
          422,
          "Rosto não identificado com segurança. Tente novamente ou procure o responsável.",
          "FACE_NOT_IDENTIFIED",
        );
      }
      return json(req, {
        employeeId: employee.id,
        employeeName: employee.nome,
        companyId: employee.empresa_id,
      });
    }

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

      if (
        !await hasBiometricAuthorization(
          supabase,
          body.organizationId,
          body.employeeId,
        )
      ) {
        throw new HttpError(
          422,
          "Biometria não habilitada pelo responsável.",
          "BIOMETRIC_GOVERNANCE_REQUIRED",
        );
      }

      const providerSessionId = crypto.randomUUID();
      const challengeDirection = randomDirection();
      const expiresAt = new Date(Date.now() + 3 * 60_000);
      const { data: session, error: sessionError } = await supabase
        .from("biometric_sessions")
        .insert({
          organization_id: body.organizationId,
          employee_id: body.employeeId,
          device_id: deviceId,
          provider: "uniface-4.5.0-passive-v1",
          provider_session_id: providerSessionId,
          challenge_direction: challengeDirection,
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

      return json(req, {
        sessionId: session.id,
        challengeDirection,
        expiresAt: expiresAt.toISOString(),
      }, 201);
    }

    if (
      body.action !== "result" || !body.sessionId || !validFrames(body.frames)
    ) {
      throw new HttpError(400, "Sessão e três imagens JPEG são obrigatórias.");
    }
    const { data: session, error: sessionError } = await supabase
      .from("biometric_sessions")
      .select(
        "id, employee_id, organization_id, device_id, provider, provider_session_id, challenge_direction, status, expires_at",
      )
      .eq("id", body.sessionId)
      .eq("organization_id", body.organizationId)
      .maybeSingle();
    if (
      sessionError || !session ||
      !["uniface-4.5.0", "uniface-4.5.0-passive-v1"].includes(
        session.provider,
      ) ||
      session.status !== "created" || !session.challenge_direction
    ) {
      throw new HttpError(409, "Sessão biométrica inválida ou já processada.");
    }
    if (session.device_id !== deviceId) {
      throw new HttpError(403, "Terminal diferente do início da sessão.");
    }
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      await markFailed(supabase, session.id);
      throw new HttpError(410, "Sessão biométrica expirada.");
    }

    const { data: employee } = await supabase
      .from("employees")
      .select("foto_base64, empresa_id, facial_enabled")
      .eq("ativo", true)
      .eq("facial_enabled", true)
      .eq("id", session.employee_id)
      .eq("organization_id", body.organizationId)
      .maybeSingle();
    if (!employee?.foto_base64) {
      await markFailed(supabase, session.id);
      throw new HttpError(422, "Foto de referência indisponível.");
    }
    if (deviceCompanyId && deviceCompanyId !== employee.empresa_id) {
      throw new HttpError(403, "Terminal de outro estabelecimento.");
    }

    const passive = session.provider === "uniface-4.5.0-passive-v1";
    const trustedReferences = passive
      ? (await loadFaceReferences(supabase, body.organizationId, [{
        id: session.employee_id,
        foto_base64: employee.foto_base64,
      }])).get(session.employee_id)?.filter((item) => item.source === "admin")
        .map((item) => item.vector) || []
      : [];
    const provider = await callUniFace({
      session_id: session.provider_session_id,
      direction: session.challenge_direction as ChallengeDirection,
      reference: employee.foto_base64,
      frames: body.frames,
      ...(passive
        ? { mode: "passive", trusted_templates: trustedReferences }
        : {}),
    });
    if (provider.status === 503 || provider.status === 408) {
      throw new HttpError(
        503,
        "O provedor UniFace está ocupado ou indisponível.",
        "BIOMETRIC_PROVIDER_UNAVAILABLE",
      );
    }
    if (provider.status === 422) {
      await markFailed(supabase, session.id);
      throw new HttpError(
        422,
        "Não foi possível capturar o rosto com clareza. Melhore a iluminação e mantenha apenas uma pessoa na câmera.",
        "INVALID_BIOMETRIC_CAPTURE",
      );
    }
    if (
      !provider.body || provider.body.session_id !== session.provider_session_id
    ) {
      await markFailed(supabase, session.id);
      throw new HttpError(
        422,
        "Resposta biométrica inválida.",
        "INVALID_BIOMETRIC_PROOF",
      );
    }

    const confidence = boundedScore(provider.body.minimum_cosine);
    const livenessScore = boundedScore(provider.body.minimum_real_probability);
    if (confidence === null || livenessScore === null) {
      await markFailed(supabase, session.id);
      throw new HttpError(
        422,
        "Pontuação biométrica inválida.",
        "INVALID_BIOMETRIC_PROOF",
      );
    }
    const verifiedAt = new Date().toISOString();
    const passed = provider.status === 200 && provider.body.passed === true;
    const captureDigest = passed && passive
      ? await sha256String(body.frames[0])
      : null;
    const referenceDigest = passed && passive
      ? await sha256String(employee.foto_base64)
      : null;
    const hash = await proofHash([
      session.provider_session_id,
      body.organizationId,
      session.employee_id,
      session.challenge_direction,
      confidence,
      livenessScore,
      passed,
      provider.body.calibration,
      verifiedAt,
    ]);
    const { data: verified, error: verificationError } = await supabase
      .from("biometric_sessions")
      .update({
        status: passed ? "passed" : "failed",
        confidence,
        liveness_score: livenessScore,
        proof_hash: hash,
        verified_at: verifiedAt,
        uniface_capture_digest: captureDigest,
        uniface_reference_digest: referenceDigest,
      })
      .eq("id", session.id)
      .eq("organization_id", body.organizationId)
      .eq("status", "created")
      .gt("expires_at", verifiedAt)
      .select("id")
      .maybeSingle();
    if (verificationError) {
      throw new HttpError(500, "Falha ao gravar a verificação biométrica.");
    }
    if (!verified) {
      throw new HttpError(409, "Sessão expirada ou já processada.");
    }
    if (!passed) {
      throw new HttpError(
        422,
        "A validação não foi aprovada. Tente novamente, olhando para a câmera em um local bem iluminado.",
        "INVALID_BIOMETRIC_PROOF",
      );
    }

    return json(req, {
      passed: true,
      sessionId: session.id,
      livenessConfidence: livenessScore * 100,
      faceConfidence: confidence * 100,
    });
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
