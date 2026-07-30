import * as bcrypt from "https://deno.land/x/bcrypt@v0.4.1/mod.ts";
import { serviceClient } from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";

type PortalAction =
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
}

interface PortalSession {
  sessionId: string;
  organizationId: string;
  employeeId: string;
  companyId: string;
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
    .select("id, organization_id, employee_id, expires_at, revoked_at")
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
    .select("id, empresa_id, ativo")
    .eq("id", session.employee_id)
    .eq("organization_id", session.organization_id)
    .maybeSingle();
  if (!employee?.ativo) {
    throw new HttpError(403, "Acesso do funcionário inativo.");
  }
  await supabase.from("employee_portal_sessions")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", session.id);
  return {
    sessionId: session.id,
    organizationId: session.organization_id,
    employeeId: employee.id,
    companyId: employee.empresa_id,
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
    const body = await req.json() as PortalRequest;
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
        .eq("status", "active")
        .maybeSingle();
      if (!organization) throw new HttpError(401, "Credenciais inválidas.");

      const identifierHash = await sha256(`${organization.id}|${identifier}`);
      const since = new Date(Date.now() - 15 * 60_000).toISOString();
      const { count: recentFailures } = await supabase
        .from("portal_login_attempts")
        .select("id", { count: "exact", head: true })
        .eq("identifier_hash", identifierHash)
        .eq("succeeded", false)
        .gte("attempted_at", since);
      if ((recentFailures || 0) >= 5) {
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
      if (employee && employee.portal_nivel !== "nenhum") {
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
          authenticated = await bcrypt.compare(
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

      await supabase.from("portal_login_attempts").insert({
        organization_id: organization.id,
        identifier_hash: identifierHash,
        source_ip: sourceIp(req),
        succeeded: authenticated,
      });
      if (!employee || !authenticated) {
        throw new HttpError(401, "Credenciais inválidas.");
      }
      await supabase.from("employee_portal_credentials").update({
        failed_attempts: 0,
        locked_until: null,
      }).eq("employee_id", employee.id);

      const token = randomToken();
      const expiresAt = new Date(Date.now() + 8 * 60 * 60_000);
      await supabase.from("employee_portal_sessions").insert({
        organization_id: organization.id,
        employee_id: employee.id,
        token_hash: await sha256(token),
        expires_at: expiresAt.toISOString(),
        ip: sourceIp(req),
        user_agent: req.headers.get("user-agent"),
      });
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
    if (body.action === "logout") {
      await supabase.from("employee_portal_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", portal.sessionId);
      return json(req, { success: true });
    }

    if (body.action === "alterar-senha") {
      if (!body.senha || !body.novaSenha || body.novaSenha.length < 10) {
        throw new HttpError(
          400,
          "Informe a senha atual e uma nova senha com ao menos 10 caracteres.",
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
          password_hash: await bcrypt.hash(body.novaSenha),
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
      const documents = await Promise.all((data || []).map(async (source) => {
        const document = {
          ...source,
          recebimento_confirmado: receiptMap.has(source.id),
          recebimento_data: receiptMap.get(source.id) || null,
        };
        if (!document.file_url || /^https?:\/\//.test(document.file_url)) {
          return document;
        }
        const { data: signed, error: signError } = await supabase.storage
          .from("employee-documents")
          .createSignedUrl(document.file_url, 300);
        if (signError) {
          return { ...document, file_url: null };
        }
        return { ...document, file_url: signed.signedUrl };
      }));
      return json(req, documents);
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

    if (body.action === "assinar") {
      if (!body.closureId || !body.senha) {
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
        .select("id, timestamp, hash")
        .eq("organization_id", portal.organizationId)
        .eq("employee_id", portal.employeeId)
        .eq("ano", year)
        .eq("mes", month)
        .maybeSingle();
      if (existing) {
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
