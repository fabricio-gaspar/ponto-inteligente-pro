import { z } from "npm:zod@4.6.6";
import { requirePaidFeature } from "../_shared/paid-access.ts";
import {
  BIOMETRIC_TERM,
  BIOMETRIC_TERM_VERSION,
  biometricTermVersionMatches,
  employeeMayConfirm,
  portalLevelAllowed,
  portalSessionAllows,
} from "../_shared/employee-confirmation.ts";
import { portalPasswordFitsBcrypt } from "../_shared/portal-password.ts";
import { corsHeaders } from "../_shared/http.ts";
import bcrypt from "npm:bcryptjs@3.0.3";
import { serviceClient } from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";

type PortalAction =
  | "consentimento"
  | "consentir-biometria"
  | "revogar-biometria"
  | "ocorrencias"
  | "confirmar-ocorrencia"
  | "baixar-documento"
  | "login"
  | "logout"
  | "me"
  | "dados"
  | "assinaturas"
  | "cartao-ponto"
  | "documentos"
  | "confirmar-recebimento"
  | "afastamentos"
  | "ferias"
  | "assinar"
  | "alterar-senha";

interface PortalRequest {
  action: PortalAction;
  organizationSlug?: string;
  identificador?: string;
  senha?: string;
  ano?: number;
  mes?: number;
  doc_id?: string;
  closureId?: string;
  novaSenha?: string;
  confirmed?: boolean;
  occurrenceId?: string;
  termVersion?: string;
  termHash?: string;
  sessionScope?: "kiosk_biometric";
  companyId?: string;
}

interface PortalSession {
  sessionId: string;
  organizationId: string;
  employeeId: string;
  companyId: string;
  scope: string;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function randomToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function sourceIp(req: Request): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    null;
}

async function authenticatePortal(req: Request): Promise<PortalSession> {
  const token = req.headers.get("x-portal-token");
  if (!token || token.length < 32) {
    throw new HttpError(
      401,
      "Sessão do portal necessária.",
      "PORTAL_AUTH_REQUIRED",
    );
  }
  const supabase = serviceClient();
  const { data: session, error } = await supabase
    .from("employee_portal_sessions")
    .select(
      "id, organization_id, employee_id, expires_at, revoked_at, session_scope",
    )
    .eq("token_hash", await sha256(token))
    .maybeSingle();
  if (
    error || !session || session.revoked_at ||
    new Date(session.expires_at).getTime() <= Date.now()
  ) {
    throw new HttpError(
      401,
      "Sessão do portal inválida ou expirada.",
      "INVALID_PORTAL_SESSION",
    );
  }
  const { data: employee } = await supabase
    .from("employees")
    .select("id, empresa_id, ativo, portal_nivel")
    .eq("id", session.employee_id)
    .eq("organization_id", session.organization_id)
    .maybeSingle();
  if (
    !employee?.ativo ||
    (session.session_scope !== "kiosk_biometric" &&
      !portalLevelAllowed(employee.portal_nivel))
  ) {
    throw new HttpError(
      403,
      "Acesso do funcionário inativo.",
      "PORTAL_ACCESS_REVOKED",
    );
  }
  await supabase.from("employee_portal_sessions")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", session.id);
  return {
    sessionId: session.id,
    organizationId: session.organization_id,
    employeeId: employee.id,
    companyId: employee.empresa_id,
    scope: session.session_scope,
  };
}

function monthBounds(year: number, month: number) {
  if (
    !Number.isInteger(year) || !Number.isInteger(month) || month < 1 ||
    month > 12
  ) {
    throw new HttpError(400, "Período inválido.");
  }
  const startsOn = `${year}-${String(month).padStart(2, "0")}-01`;
  const next = new Date(Date.UTC(year, month, 1));
  const endsOn = new Date(next.getTime() - 86_400_000).toISOString().slice(
    0,
    10,
  );
  return { startsOn, endsOn };
}

async function verifyPassword(
  employeeId: string,
  password: string,
): Promise<boolean> {
  if (!portalPasswordFitsBcrypt(password)) return false;
  const supabase = serviceClient();
  const { data: credential } = await supabase
    .from("employee_portal_credentials")
    .select("password_hash, locked_until")
    .eq("employee_id", employeeId)
    .maybeSingle();
  if (!credential) return false;
  if (
    credential.locked_until &&
    new Date(credential.locked_until).getTime() > Date.now()
  ) return false;
  return bcrypt.compare(password, credential.password_hash);
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  try {
    requirePost(req);
    const parsed = z.object({
      action: z.enum([
        "login",
        "logout",
        "me",
        "dados",
        "assinaturas",
        "cartao-ponto",
        "documentos",
        "confirmar-recebimento",
        "afastamentos",
        "ferias",
        "assinar",
        "alterar-senha",
        "consentimento",
        "consentir-biometria",
        "revogar-biometria",
        "ocorrencias",
        "confirmar-ocorrencia",
        "baixar-documento",
      ]),
      organizationSlug: z.string().max(255).optional(),
      identificador: z.string().max(255).optional(),
      senha: z.string().max(1024).optional(),
      ano: z.number().int().min(1900).max(2200).optional(),
      mes: z.number().int().min(1).max(12).optional(),
      doc_id: z.guid().optional(),
      closureId: z.guid().optional(),
      occurrenceId: z.guid().optional(),
      novaSenha: z.string().max(1024).optional(),
      confirmed: z.boolean().optional(),
      termVersion: z.string().optional(),
      termHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
      sessionScope: z.literal("kiosk_biometric").optional(),
      companyId: z.guid().optional(),
    }).safeParse(await req.json());
    if (!parsed.success) throw new HttpError(400, "Dados inválidos.");
    const body = parsed.data as PortalRequest;
    const supabase = serviceClient();

    if (body.action === "login") {
      const organizationSlug = body.organizationSlug?.trim().toLowerCase();
      const identifier = body.identificador?.trim();
      const password = body.senha || "";
      if (!organizationSlug || !identifier || !password) {
        throw new HttpError(
          400,
          "Empresa, identificador e senha são obrigatórios.",
        );
      }
      const { data: organization } = await supabase
        .from("organizations")
        .select("id")
        .eq("slug", organizationSlug)
        .in("status", ["active", "ATIVA", "ativa", "ACTIVE"])
        .maybeSingle();
      if (!organization) throw new HttpError(401, "Credenciais inválidas.");
      await requirePaidFeature(
        organization.id,
        body.sessionScope === "kiosk_biometric" ? "kiosk" : "portal",
      );

      const identifierHash = await sha256(`${organization.id}|${identifier}`);
      // Reserve before bcrypt so concurrent requests share the same limit.
      const { data: attemptId, error: reservationError } = await supabase.rpc(
        "reserve_portal_login_attempt",
        { p_identifier_hash: identifierHash },
      );
      if (reservationError) {
        throw new HttpError(503, "Não foi possível validar o acesso agora.");
      }
      if (!attemptId) {
        throw new HttpError(
          429,
          "Muitas tentativas. Aguarde 15 minutos.",
          "RATE_LIMITED",
        );
      }

      const { data: employee } = await supabase
        .from("employees")
        .select(
          "id, organization_id, empresa_id, nome, matricula, numero_identificador, portal_nivel, ativo, funcao, departamento",
        )
        .eq("organization_id", organization.id)
        .eq("numero_identificador", identifier)
        .eq("ativo", true)
        .maybeSingle();
      let authenticated = false;
      let mustChangePassword = false;
      if (
        employee &&
        (body.sessionScope === "kiosk_biometric" ||
          portalLevelAllowed(employee.portal_nivel))
      ) {
        const { data: credential } = await supabase
          .from("employee_portal_credentials")
          .select(
            "password_hash, failed_attempts, locked_until, must_change_password",
          )
          .eq("employee_id", employee.id)
          .maybeSingle();
        if (
          credential &&
          (!credential.locked_until ||
            new Date(credential.locked_until).getTime() <= Date.now())
        ) {
          authenticated = portalPasswordFitsBcrypt(password) &&
            await bcrypt.compare(
              password,
              credential.password_hash,
            );
          mustChangePassword = credential.must_change_password;
          if (!authenticated) {
            const failures = credential.failed_attempts + 1;
            await supabase.from("employee_portal_credentials").update({
              failed_attempts: failures,
              locked_until: failures >= 5
                ? new Date(Date.now() + 15 * 60_000).toISOString()
                : null,
            }).eq("employee_id", employee.id);
          }
        }
      }

      const scopeMatches = body.sessionScope !== "kiosk_biometric" ||
        Boolean(body.companyId && employee?.empresa_id === body.companyId);
      // Record the outcome even when credentials are invalid. Forwarded IP is
      // diagnostic metadata and must not be used as an authorization signal.
      const { error: attemptError } = await supabase.from(
        "portal_login_attempts",
      )
        .update({
          succeeded: authenticated && scopeMatches,
          source_ip: sourceIp(req),
        }).eq("id", attemptId);
      if (attemptError) {
        throw new HttpError(503, "Não foi possível validar o acesso agora.");
      }
      if (!employee || !authenticated || !scopeMatches) {
        throw new HttpError(401, "Credenciais inválidas.");
      }
      await supabase.from("employee_portal_credentials").update({
        failed_attempts: 0,
        locked_until: null,
      }).eq("employee_id", employee.id);

      const token = randomToken();
      const scope = body.sessionScope === "kiosk_biometric"
        ? "kiosk_biometric"
        : "portal";
      const expiresAt = new Date(
        Date.now() +
          (scope === "kiosk_biometric" ? 5 * 60_000 : 8 * 60 * 60_000),
      );
      const { error: sessionError } = await supabase.from(
        "employee_portal_sessions",
      ).insert({
        organization_id: organization.id,
        employee_id: employee.id,
        token_hash: await sha256(token),
        session_scope: scope,
        expires_at: expiresAt.toISOString(),
        ip: sourceIp(req),
        user_agent: req.headers.get("user-agent"),
      });
      if (sessionError) {
        throw new HttpError(503, "Não foi possível iniciar a sessão.");
      }
      const { data: company } = await supabase
        .from("companies").select("nome").eq("id", employee.empresa_id)
        .maybeSingle();
      return json(req, {
        success: true,
        token,
        expiresAt: expiresAt.toISOString(),
        employee: {
          id: employee.id,
          nome: employee.nome,
          matricula: employee.matricula,
          numero_identificador: employee.numero_identificador,
          empresa_id: employee.empresa_id,
          empresa_nome: company?.nome || "",
          funcao: employee.funcao,
          departamento: employee.departamento,
          portal_nivel: employee.portal_nivel,
          must_change_password: mustChangePassword,
        },
      });
    }

    const portal = await authenticatePortal(req);
    if (!portalSessionAllows(portal.scope, body.action)) {
      throw new HttpError(
        403,
        "Operação não permitida para esta sessão.",
        "PORTAL_SCOPE_FORBIDDEN",
      );
    }
    if (body.action === "logout") {
      const { error } = await supabase.from("employee_portal_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", portal.sessionId);
      if (error) {
        throw new HttpError(503, "Não foi possível encerrar a sessão.");
      }
      return json(req, { success: true });
    }

    await requirePaidFeature(
      portal.organizationId,
      portal.scope === "kiosk_biometric" ? "kiosk" : "portal",
    );

    if (body.action === "alterar-senha") {
      if (
        !body.senha || !body.novaSenha || body.novaSenha.length < 10 ||
        !portalPasswordFitsBcrypt(body.novaSenha)
      ) {
        throw new HttpError(
          400,
          "Informe a senha atual e uma nova senha com ao menos 10 caracteres e no máximo 72 bytes.",
        );
      }
      if (!await verifyPassword(portal.employeeId, body.senha)) {
        throw new HttpError(401, "Senha atual inválida.");
      }
      if (body.senha === body.novaSenha) {
        throw new HttpError(
          400,
          "A nova senha precisa ser diferente da atual.",
        );
      }
      const { error } = await supabase
        .from("employee_portal_credentials")
        .update({
          password_hash: await bcrypt.hash(body.novaSenha, 10),
          must_change_password: false,
          password_updated_at: new Date().toISOString(),
          failed_attempts: 0,
          locked_until: null,
        })
        .eq("organization_id", portal.organizationId)
        .eq("employee_id", portal.employeeId);
      if (error) throw error;
      await supabase.from("employee_portal_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("organization_id", portal.organizationId)
        .eq("employee_id", portal.employeeId)
        .neq("id", portal.sessionId)
        .is("revoked_at", null);
      return json(req, { success: true });
    }

    const { data: portalCredential } = await supabase
      .from("employee_portal_credentials")
      .select("must_change_password")
      .eq("organization_id", portal.organizationId)
      .eq("employee_id", portal.employeeId)
      .maybeSingle();
    if (
      portalCredential?.must_change_password &&
      body.action !== "dados" &&
      body.action !== "me"
    ) {
      throw new HttpError(
        403,
        "Troque a senha inicial antes de acessar os demais recursos.",
        "PASSWORD_CHANGE_REQUIRED",
      );
    }

    if (body.action === "dados" || body.action === "me") {
      const { data: employee, error } = await supabase
        .from("employees")
        .select(
          "id, nome, cpf, matricula, numero_identificador, empresa_id, horario_id, funcao, departamento, data_admissao, email, telefone, celular, endereco, cidade, estado, cep, portal_nivel",
        )
        .eq("id", portal.employeeId)
        .eq("organization_id", portal.organizationId)
        .single();
      if (error) throw error;
      const [{ data: company }, { data: schedule }] = await Promise.all([
        supabase.from("companies").select("nome").eq("id", portal.companyId)
          .single(),
        supabase.from("schedules").select("descricao").eq(
          "id",
          employee.horario_id,
        ).single(),
      ]);
      return json(req, {
        ...employee,
        empresa_nome: company?.nome || "",
        horario_descricao: schedule?.descricao || "",
      });
    }

    if (body.action === "assinaturas") {
      const [{ data: closures }, { data: signatures }] = await Promise.all([
        supabase.from("period_closures")
          .select("id, starts_on, ends_on, closed_at, snapshot_hash")
          .eq("organization_id", portal.organizationId)
          .eq("company_id", portal.companyId)
          .eq("status", "closed")
          .order("starts_on", { ascending: false }),
        supabase.from("assinaturas")
          .select("id, period_closure_id, ano, mes, timestamp, hash")
          .eq("organization_id", portal.organizationId)
          .eq("employee_id", portal.employeeId),
      ]);
      return json(
        req,
        (closures || []).map((closure) => {
          const starts = new Date(`${closure.starts_on}T12:00:00Z`);
          const signature = (signatures || [])
            .find((item) => item.period_closure_id === closure.id);
          return {
            closureId: closure.id,
            ano: starts.getUTCFullYear(),
            mes: starts.getUTCMonth() + 1,
            fechadoEm: closure.closed_at,
            snapshotHash: closure.snapshot_hash,
            assinatura: signature || null,
          };
        }),
      );
    }

    if (body.action === "cartao-ponto") {
      const { startsOn, endsOn } = monthBounds(body.ano || 0, body.mes || 0);
      const { data: closure } = await supabase.from("period_closures")
        .select("id, snapshot, snapshot_hash, closed_at")
        .eq("organization_id", portal.organizationId)
        .eq("company_id", portal.companyId)
        .eq("status", "closed")
        .lte("starts_on", startsOn)
        .gte("ends_on", endsOn)
        .maybeSingle();
      if (!closure) {
        throw new HttpError(404, "Este período ainda não foi fechado.");
      }
      const snapshot = closure.snapshot as Record<string, unknown>;
      const employees = Array.isArray(snapshot.employees)
        ? snapshot.employees
        : [];
      const employeeCard = employees.find((item) =>
        typeof item === "object" && item !== null &&
        (item as Record<string, unknown>).employeeId === portal.employeeId
      );
      if (!employeeCard) {
        throw new HttpError(
          404,
          "Espelho do funcionário não encontrado no fechamento.",
        );
      }
      return json(req, {
        closureId: closure.id,
        snapshotHash: closure.snapshot_hash,
        closedAt: closure.closed_at,
        timecard: employeeCard,
      });
    }

    if (body.action === "documentos") {
      const [{ data, error }, { data: receipts, error: receiptsError }] =
        await Promise.all([
          supabase.from("employee_documents")
            .select(
              "id, titulo, descricao, tipo, referencia, file_name, file_url, created_at",
            )
            .eq("organization_id", portal.organizationId)
            .eq("employee_id", portal.employeeId)
            .order("created_at", { ascending: false }),
          supabase.from("document_receipts")
            .select("document_id, acknowledged_at")
            .eq("organization_id", portal.organizationId)
            .eq("employee_id", portal.employeeId),
        ]);
      if (error) throw error;
      if (receiptsError) throw receiptsError;
      const receiptMap = new Map(
        (receipts || []).map((receipt) => [
          receipt.document_id,
          receipt.acknowledged_at,
        ]),
      );
      return json(
        req,
        (data || []).map((source) => ({
          ...source,
          file_url: source.file_url ? "protected" : null,
          recebimento_confirmado: receiptMap.has(source.id),
          recebimento_data: receiptMap.get(source.id) || null,
        })),
      );
    }

    if (body.action === "baixar-documento") {
      if (!body.doc_id) throw new HttpError(400, "Documento obrigatório.");
      const { data: document } = await supabase.from("employee_documents")
        .select("file_url,file_name")
        .eq("id", body.doc_id).eq("employee_id", portal.employeeId).eq(
          "organization_id",
          portal.organizationId,
        ).maybeSingle();
      if (
        !document?.file_url ||
        !document.file_url.startsWith(
          `${portal.organizationId}/${portal.employeeId}/`,
        )
      ) {
        throw new HttpError(
          404,
          "Arquivo privado não disponível. Solicite novo envio à empresa.",
        );
      }
      const { data: file, error } = await supabase.storage.from(
        "employee-documents",
      ).download(document.file_url);
      if (error || !file) throw new HttpError(404, "Arquivo não encontrado.");
      await authenticatePortal(req);
      return new Response(file, {
        headers: {
          ...corsHeaders(req),
          "Content-Type": file.type || "application/octet-stream",
          "Content-Disposition": `attachment; filename*=UTF-8''${
            encodeURIComponent(document.file_name || "documento")
          }`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (body.action === "confirmar-recebimento") {
      if (!body.doc_id) throw new HttpError(400, "Documento obrigatório.");
      const { data: document } = await supabase.from("employee_documents")
        .select("id")
        .eq("id", body.doc_id)
        .eq("organization_id", portal.organizationId)
        .eq("employee_id", portal.employeeId)
        .maybeSingle();
      if (!document) throw new HttpError(404, "Documento não encontrado.");
      const { error } = await supabase.from("document_receipts").insert({
        organization_id: portal.organizationId,
        document_id: document.id,
        employee_id: portal.employeeId,
        ip: sourceIp(req),
        user_agent: req.headers.get("user-agent"),
      });
      if (error && error.code !== "23505") throw error;
      return json(req, { success: true });
    }

    if (body.action === "afastamentos" || body.action === "ferias") {
      const { data: occurrences, error } = await supabase
        .from("attendance_occurrences")
        .select(
          "id, occurrence_type, starts_on, ends_on, reason, status, created_at",
        )
        .eq("organization_id", portal.organizationId)
        .eq("employee_id", portal.employeeId)
        .eq("status", "approved")
        .in(
          "occurrence_type",
          body.action === "ferias" ? ["vacation"] : ["leave", "vacation"],
        )
        .order("starts_on", { ascending: false });
      if (error) throw error;
      if (body.action === "ferias") {
        const { data: employee } = await supabase.from("employees")
          .select("data_admissao").eq("id", portal.employeeId).single();
        return json(req, {
          data_admissao: employee?.data_admissao,
          ferias_gozadas: occurrences || [],
        });
      }
      return json(req, occurrences || []);
    }

    if (body.action === "consentimento") {
      const { data: consents, error } = await supabase.from(
        "biometric_consents",
      ).select("id,data_aceite,versao_termo").eq(
        "employee_id",
        portal.employeeId,
      ).eq("organization_id", portal.organizationId).order("data_aceite", {
        ascending: false,
      }).limit(1);
      if (error) throw error;
      return json(req, {
        term: BIOMETRIC_TERM,
        version: BIOMETRIC_TERM_VERSION,
        termHash: await sha256(BIOMETRIC_TERM),
        consent: consents?.[0] || null,
      });
    }
    if (
      body.action === "consentir-biometria" ||
      body.action === "revogar-biometria"
    ) {
      const revoke = body.action === "revogar-biometria";
      const termHash = await sha256(BIOMETRIC_TERM);
      if (
        !revoke &&
        ((portal.scope === "kiosk_biometric" &&
          (!body.termVersion || !body.termHash)) ||
          !biometricTermVersionMatches(body.termVersion) ||
          (body.termHash !== undefined && body.termHash !== termHash))
      ) {
        throw new HttpError(
          409,
          "O termo foi atualizado. Consulte a versão vigente antes de consentir.",
          "BIOMETRIC_TERM_VERSION_MISMATCH",
        );
      }
      if (
        !employeeMayConfirm(
          body.confirmed,
          await verifyPassword(portal.employeeId, body.senha || ""),
        )
      ) throw new HttpError(401, "Confirme sua escolha e senha.");
      if (!revoke) {
        await requirePaidFeature(portal.organizationId, "biometria");
        const { data: employee, error: requestError } = await supabase.from(
          "employees",
        )
          .select("biometric_requested,foto_base64").eq("id", portal.employeeId)
          .eq("organization_id", portal.organizationId).eq(
            "empresa_id",
            portal.companyId,
          ).maybeSingle();
        if (requestError) throw requestError;
        if (!employee?.biometric_requested || !employee.foto_base64) {
          throw new HttpError(
            403,
            "O responsável precisa solicitar a biometria e cadastrar a foto antes da autorização.",
          );
        }
      }
      const { error } = await supabase.rpc("record_employee_biometric_choice", {
        p_session_id: portal.sessionId,
        p_organization_id: portal.organizationId,
        p_employee_id: portal.employeeId,
        p_company_id: portal.companyId,
        p_revoke: revoke,
        p_version: BIOMETRIC_TERM_VERSION,
        p_term_hash: termHash,
        p_ip: sourceIp(req),
      });
      if (error?.code === "P0001") {
        throw new HttpError(
          401,
          "Sessão do portal inválida ou expirada.",
          "INVALID_PORTAL_SESSION",
        );
      }
      if (error) throw error;
      return json(req, { success: true });
    }
    if (body.action === "ocorrencias") {
      const { data, error } = await supabase.from("attendance_occurrences")
        .select("id,occurrence_type,starts_on,ends_on,reason,status").eq(
          "organization_id",
          portal.organizationId,
        ).eq("employee_id", portal.employeeId).order("starts_on", {
          ascending: false,
        });
      if (error) throw error;
      const { data: receipts, error: receiptError } = await supabase.from(
        "occurrence_acknowledgments",
      ).select("occurrence_id,acknowledged_at").eq(
        "organization_id",
        portal.organizationId,
      ).eq("employee_id", portal.employeeId);
      if (receiptError) throw receiptError;
      return json(
        req,
        (data || []).map((item) => ({
          ...item,
          acknowledged_at: receipts?.find((r) =>
            r.occurrence_id === item.id
          )?.acknowledged_at || null,
        })),
      );
    }
    if (body.action === "confirmar-ocorrencia") {
      if (
        !body.occurrenceId ||
        !employeeMayConfirm(
          body.confirmed,
          await verifyPassword(portal.employeeId, body.senha || ""),
        )
      ) throw new HttpError(401, "Confirme sua ciência e senha.");
      const { data: occurrence } = await supabase.from("attendance_occurrences")
        .select("id,occurrence_type,starts_on,ends_on,reason,status").eq(
          "id",
          body.occurrenceId,
        ).eq("organization_id", portal.organizationId).eq(
          "employee_id",
          portal.employeeId,
        ).maybeSingle();
      if (!occurrence) throw new HttpError(404, "Ocorrência não encontrada.");
      const payload = {
        ...occurrence,
        employeeId: portal.employeeId,
        sessionId: portal.sessionId,
      };
      const { error } = await supabase.from("occurrence_acknowledgments")
        .insert({
          organization_id: portal.organizationId,
          employee_id: portal.employeeId,
          occurrence_id: occurrence.id,
          payload,
          payload_hash: await sha256(JSON.stringify(payload)),
          ip: sourceIp(req),
        });
      if (error && error.code !== "23505") throw error;
      return json(req, { success: true });
    }

    if (body.action === "assinar") {
      if (!body.closureId || !body.senha || body.confirmed !== true) {
        throw new HttpError(400, "Fechamento e senha são obrigatórios.");
      }
      if (!await verifyPassword(portal.employeeId, body.senha)) {
        throw new HttpError(401, "Senha inválida.");
      }
      const { data: closure } = await supabase.from("period_closures")
        .select("id, starts_on, snapshot, snapshot_hash")
        .eq("id", body.closureId)
        .eq("organization_id", portal.organizationId)
        .eq("company_id", portal.companyId)
        .eq("status", "closed")
        .maybeSingle();
      if (!closure) throw new HttpError(404, "Fechamento não encontrado.");
      const employees =
        Array.isArray((closure.snapshot as Record<string, unknown>).employees)
          ? (closure.snapshot as Record<string, unknown>).employees as unknown[]
          : [];
      const employeeCard = employees.find((item) =>
        typeof item === "object" && item !== null &&
        (item as Record<string, unknown>).employeeId === portal.employeeId
      );
      if (!employeeCard) throw new HttpError(404, "Espelho não encontrado.");
      const secret = Deno.env.get("PORTAL_SIGNATURE_SECRET");
      if (!secret || secret.length < 32) {
        throw new HttpError(
          500,
          "Assinatura eletrônica não configurada.",
          "SERVER_CONFIG",
        );
      }
      const signedAt = new Date().toISOString();
      const payload = JSON.stringify({
        closureId: closure.id,
        closureHash: closure.snapshot_hash,
        employeeId: portal.employeeId,
        employeeCard,
        signedAt,
      });
      const key = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"],
      );
      const signature = await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(payload),
      );
      const signatureHash = [...new Uint8Array(signature)]
        .map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const start = new Date(`${closure.starts_on}T12:00:00Z`);
      const year = start.getUTCFullYear();
      const month = start.getUTCMonth() + 1;
      const { data: existing } = await supabase
        .from("assinaturas")
        .select("id, timestamp, hash, period_closure_id")
        .eq("organization_id", portal.organizationId)
        .eq("employee_id", portal.employeeId)
        .eq("ano", year)
        .eq("mes", month)
        .maybeSingle();
      if (existing) {
        if (existing.period_closure_id !== closure.id) {
          throw new HttpError(
            409,
            "Existe uma assinatura preservada de outro fechamento deste mês. Solicite revisão à gestão.",
          );
        }
        return json(req, { success: true, signature: existing });
      }
      const { data, error } = await supabase.from("assinaturas").insert({
        organization_id: portal.organizationId,
        employee_id: portal.employeeId,
        ano: year,
        mes: month,
        hash: signatureHash,
        ip: sourceIp(req),
        period_closure_id: closure.id,
        signed_payload: JSON.parse(payload),
        auth_method: "portal_password",
        timestamp: signedAt,
      }).select("id, timestamp, hash").single();
      if (error) throw error;
      return json(req, { success: true, signature: data });
    }

    throw new HttpError(400, "Ação não reconhecida.");
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
