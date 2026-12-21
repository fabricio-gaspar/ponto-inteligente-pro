import { z } from "npm:zod@4.6.6";
import { invitationIsConfirmed } from "../_shared/employee-confirmation.ts";
import { portalPasswordFitsBcrypt } from "../_shared/portal-password.ts";
import { numericPairingCode } from "../_shared/kiosk-pairing.ts";
import {
  fileResponse,
  requireLiveUserSession,
} from "../_shared/document-access.ts";
import { requirePaidFeature } from "../_shared/paid-access.ts";
import {
  authorizeUser,
  type OrganizationRole,
  serviceClient,
} from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";
import bcrypt from "npm:bcryptjs@3.0.3";

type ManageableRole = Exclude<OrganizationRole, "auditor"> | "auditor";

interface AccessRequest {
  action:
    | "document-download"
    | "list"
    | "invite"
    | "change-role"
    | "deactivate"
    | "portal-status"
    | "portal-set-password"
    | "portal-disconnect"
    | "device-list"
    | "device-create"
    | "device-pair"
    | "device-pair-numeric"
    | "device-revoke";
  organizationId: string;
  userId?: string;
  email?: string;
  confirmed?: boolean;
  name?: string;
  role?: ManageableRole;
  employeeId?: string;
  password?: string;
  companyId?: string;
  deviceId?: string;
  deviceName?: string;
  documentId?: string;
}

const allowedRoles: ManageableRole[] = [
  "owner",
  "admin",
  "manager",
  "operator",
  "auditor",
];

async function ownerCount(organizationId: string): Promise<number> {
  const supabase = serviceClient();
  const { count, error } = await supabase
    .from("organization_memberships")
    .select("user_id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("ativo", true)
    .eq("role", "owner");
  if (error) throw error;
  return count || 0;
}

function randomSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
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

async function audit(
  organizationId: string,
  userId: string,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await serviceClient().from("audit_logs").insert({
    organization_id: organizationId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    user_id: userId,
    details,
  });
  if (error) throw error;
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;

  try {
    requirePost(req);
    const parsed = z.object({
      action: z.enum([
        "document-download",
        "list",
        "invite",
        "change-role",
        "deactivate",
        "portal-status",
        "portal-set-password",
        "portal-disconnect",
        "device-list",
        "device-create",
        "device-pair",
        "device-pair-numeric",
        "device-revoke",
      ]),
      organizationId: z.guid(),
      userId: z.guid().optional(),
      employeeId: z.guid().optional(),
      companyId: z.guid().optional(),
      deviceId: z.guid().optional(),
      documentId: z.guid().optional(),
      email: z.string().email().max(255).optional(),
      name: z.string().max(255).optional(),
      deviceName: z.string().max(255).optional(),
      password: z.string().max(1024).optional(),
      role: z.enum(["owner", "admin", "manager", "operator", "auditor"])
        .optional(),
      confirmed: z.boolean().optional(),
    }).safeParse(await req.json());
    if (!parsed.success) throw new HttpError(400, "Dados inválidos.");
    const body = parsed.data as AccessRequest;
    if (!body.organizationId || !body.action) {
      throw new HttpError(400, "Organização e ação são obrigatórias.");
    }

    const actor = await authorizeUser(req, body.organizationId, [
      "owner",
      "admin",
      "manager",
    ]);
    const supabase = serviceClient();

    if (body.action === "document-download") {
      await requireLiveUserSession(req);
      if (!body.documentId || !/^[0-9a-f-]{36}$/i.test(body.documentId)) {
        throw new HttpError(400, "Documento obrigatório.");
      }
      const { data: document } = await supabase.from("employee_documents")
        .select("file_url,file_name,employee_id").eq("id", body.documentId).eq(
          "organization_id",
          body.organizationId,
        ).maybeSingle();
      if (
        !document?.file_url ||
        !document.file_url.startsWith(
          `${body.organizationId}/${document.employee_id}/`,
        )
      ) {
        throw new HttpError(
          404,
          "Arquivo privado não disponível. Envie novamente o documento.",
        );
      }
      const { data: file, error } = await supabase.storage.from(
        "employee-documents",
      ).download(document.file_url);
      if (error || !file) throw new HttpError(404, "Arquivo não encontrado.");
      await requireLiveUserSession(req);
      await authorizeUser(req, body.organizationId, [
        "owner",
        "admin",
        "manager",
      ]);
      return fileResponse(req, file, document.file_name || "documento");
    }

    if (body.action.startsWith("portal-")) {
      if (!body.employeeId) {
        throw new HttpError(400, "Funcionário obrigatório.");
      }
      const { data: employee, error: employeeError } = await supabase
        .from("employees")
        .select("id, portal_nivel")
        .eq("organization_id", body.organizationId)
        .eq("id", body.employeeId)
        .maybeSingle();
      if (employeeError || !employee) {
        throw new HttpError(404, "Funcionário não encontrado.");
      }

      if (body.action === "portal-status") {
        const [{ data: credential }, { count: activeSessions }] = await Promise
          .all([
            supabase
              .from("employee_portal_credentials")
              .select("employee_id, password_updated_at")
              .eq("organization_id", body.organizationId)
              .eq("employee_id", body.employeeId)
              .maybeSingle(),
            supabase
              .from("employee_portal_sessions")
              .select("id", { count: "exact", head: true })
              .eq("organization_id", body.organizationId)
              .eq("employee_id", body.employeeId)
              .is("revoked_at", null)
              .gt("expires_at", new Date().toISOString()),
          ]);
        return json(req, {
          portalLevel: employee.portal_nivel,
          passwordConfigured: Boolean(credential),
          activeSessions: activeSessions || 0,
          passwordUpdatedAt: credential?.password_updated_at || null,
        });
      }

      if (body.action === "portal-set-password") {
        if (
          !body.password || body.password.length < 10 ||
          !portalPasswordFitsBcrypt(body.password)
        ) {
          throw new HttpError(
            400,
            "A senha precisa ter ao menos 10 caracteres e no máximo 72 bytes.",
          );
        }
        const passwordHash = await bcrypt.hash(body.password, 10);
        const { error } = await supabase
          .from("employee_portal_credentials")
          .upsert({
            organization_id: body.organizationId,
            employee_id: body.employeeId,
            password_hash: passwordHash,
            failed_attempts: 0,
            locked_until: null,
            must_change_password: true,
            password_updated_at: new Date().toISOString(),
            password_updated_by: actor.userId,
          }, { onConflict: "employee_id" });
        if (error) throw error;
        await Promise.all([
          supabase.from("employees").update({ portal_senha: null })
            .eq("organization_id", body.organizationId)
            .eq("id", body.employeeId),
          supabase.from("employee_portal_sessions")
            .update({ revoked_at: new Date().toISOString() })
            .eq("organization_id", body.organizationId)
            .eq("employee_id", body.employeeId)
            .is("revoked_at", null),
        ]);
        await audit(
          body.organizationId,
          actor.userId,
          "PORTAL_PASSWORD_RESET",
          "employee",
          body.employeeId,
        );
        return json(req, { success: true });
      }

      await supabase
        .from("employee_portal_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("organization_id", body.organizationId)
        .eq("employee_id", body.employeeId)
        .is("revoked_at", null);
      await audit(
        body.organizationId,
        actor.userId,
        "PORTAL_SESSIONS_REVOKED",
        "employee",
        body.employeeId,
      );
      return json(req, { success: true });
    }

    if (body.action.startsWith("device-")) {
      if (actor.role === "manager") {
        throw new HttpError(
          403,
          "Somente administradores gerenciam dispositivos.",
        );
      }
      if (body.action === "device-list") {
        const { data, error } = await supabase
          .from("kiosk_devices")
          .select(
            "id, public_id, company_id, name, status, last_seen_at, created_at",
          )
          .eq("organization_id", body.organizationId)
          .order("created_at", { ascending: false });
        if (error) throw error;
        return json(req, data || []);
      }
      if (
        body.action === "device-pair" || body.action === "device-pair-numeric"
      ) {
        await requirePaidFeature(body.organizationId, "kiosk");
        if (!body.companyId || !body.deviceName?.trim()) {
          throw new HttpError(
            400,
            "Informe o estabelecimento e o nome do dispositivo.",
          );
        }
        if (body.action === "device-pair-numeric") {
          // Retry the very unlikely collision with another active code.
          for (let attempt = 0; attempt < 5; attempt++) {
            const code = numericPairingCode();
            const { data, error } = await supabase.rpc(
              "create_numeric_kiosk_pairing",
              {
                p_org: body.organizationId,
                p_company: body.companyId,
                p_name: body.deviceName.trim(),
                p_code: code,
                p_actor: actor.userId,
              },
            );
            if (!error && data?.expires_at) {
              return json(req, { code, expiresAt: data.expires_at }, 201);
            }
            if (error?.code !== "23505") break;
          }
          throw new HttpError(
            400,
            "Não foi possível criar o código de vinculação.",
          );
        }
        const code = randomSecret().slice(0, 32);
        const { data, error } = await supabase.rpc("create_kiosk_pairing", {
          p_org: body.organizationId,
          p_company: body.companyId,
          p_name: body.deviceName.trim(),
          p_hash: await sha256(code),
          p_actor: actor.userId,
        });
        if (error) {
          throw new HttpError(
            400,
            "Não foi possível criar o código de vinculação.",
          );
        }
        return json(req, { code, expiresAt: data.expires_at }, 201);
      }
      if (body.action === "device-create") {
        await requirePaidFeature(body.organizationId, "kiosk");
        if (!body.companyId || !body.deviceName?.trim()) {
          throw new HttpError(
            400,
            "Estabelecimento e nome do dispositivo são obrigatórios.",
          );
        }
        const { data: company } = await supabase
          .from("companies")
          .select("id")
          .eq("organization_id", body.organizationId)
          .eq("id", body.companyId)
          .maybeSingle();
        if (!company) {
          throw new HttpError(404, "Estabelecimento não encontrado.");
        }
        const secret = randomSecret();
        const { data, error } = await supabase
          .from("kiosk_devices")
          .insert({
            organization_id: body.organizationId,
            company_id: body.companyId,
            name: body.deviceName.trim(),
            secret_hash: await sha256(secret),
            status: "active",
            created_by: actor.userId,
          })
          .select("id, public_id, company_id, name, status, created_at")
          .single();
        if (error) throw error;
        await audit(
          body.organizationId,
          actor.userId,
          "KIOSK_DEVICE_CREATED",
          "kiosk_device",
          data.id,
          { companyId: body.companyId, name: body.deviceName.trim() },
        );
        return json(req, { ...data, secret }, 201);
      }
      if (!body.deviceId) throw new HttpError(400, "Dispositivo obrigatório.");
      const { error } = await supabase
        .from("kiosk_devices")
        .update({ status: "revoked", updated_at: new Date().toISOString() })
        .eq("organization_id", body.organizationId)
        .eq("id", body.deviceId);
      if (error) throw error;
      await audit(
        body.organizationId,
        actor.userId,
        "KIOSK_DEVICE_REVOKED",
        "kiosk_device",
        body.deviceId,
      );
      return json(req, { success: true });
    }

    if (actor.role === "manager") {
      throw new HttpError(403, "Somente administradores gerenciam membros.");
    }

    if (body.action === "list") {
      const { data: memberships, error } = await supabase
        .from("organization_memberships")
        .select("user_id, role, ativo, created_at")
        .eq("organization_id", body.organizationId)
        .order("created_at");
      if (error) throw error;

      const userIds = (memberships || []).map(({ user_id }) => user_id);
      const { data: profiles } = userIds.length
        ? await supabase
          .from("profiles")
          .select("user_id, nome, email")
          .in("user_id", userIds)
        : { data: [] };
      const profileMap = new Map(
        (profiles || []).map((profile) => [profile.user_id, profile]),
      );
      const users = await Promise.all(
        (memberships || []).map(async (membership) => {
          const profile = profileMap.get(membership.user_id);
          if (profile?.email) return { ...membership, ...profile };
          const { data } = await supabase.auth.admin.getUserById(
            membership.user_id,
          );
          return {
            ...membership,
            nome: profile?.nome || data.user?.user_metadata?.nome || "Usuário",
            email: data.user?.email || "",
          };
        }),
      );
      return json(req, users);
    }

    if (body.action === "invite") {
      if (!invitationIsConfirmed(body.confirmed)) {
        throw new HttpError(400, "Confirme explicitamente o convite.");
      }
      const email = body.email?.trim().toLowerCase();
      const role = body.role;
      if (
        !email || !email.includes("@") || !role || !allowedRoles.includes(role)
      ) {
        throw new HttpError(400, "E-mail ou perfil inválido.");
      }
      if (
        role === "owner" && actor.role !== "owner" &&
        actor.role !== "platform_admin"
      ) {
        throw new HttpError(
          403,
          "Somente o proprietário pode convidar outro proprietário.",
        );
      }

      const { data: listed, error: listError } = await supabase.auth.admin
        .listUsers({
          page: 1,
          perPage: 1000,
        });
      if (listError) throw listError;
      let invitedUser = listed.users.find(
        (user) => user.email?.toLowerCase() === email,
      );
      let invitationSent = false;

      if (!invitedUser) {
        const appUrl = Deno.env.get("PUBLIC_APP_URL");
        if (!appUrl) {
          throw new HttpError(
            500,
            "URL pública não configurada.",
            "SERVER_CONFIG",
          );
        }
        const { data, error } = await supabase.auth.admin.inviteUserByEmail(
          email,
          {
            data: { nome: body.name?.trim() || email.split("@")[0] },
            redirectTo: `${appUrl.replace(/\/$/, "")}/?auth_flow=invite`,
          },
        );
        if (error || !data.user) {
          throw new HttpError(409, error?.message || "Convite não enviado.");
        }
        invitedUser = data.user;
        invitationSent = true;
      }

      const { data: existingMembership, error: membershipReadError } =
        await supabase
          .from("organization_memberships")
          .select("role, ativo")
          .eq("organization_id", body.organizationId)
          .eq("user_id", invitedUser.id)
          .maybeSingle();
      if (membershipReadError) throw membershipReadError;

      if (existingMembership?.role === "owner" && role !== "owner") {
        if (actor.role !== "owner" && actor.role !== "platform_admin") {
          throw new HttpError(
            403,
            "Somente o proprietário pode alterar esse perfil.",
          );
        }
        // Owner changes must use the dedicated action and its last-owner check.
        throw new HttpError(
          409,
          "Altere o perfil do proprietário pelo Controle de Acesso.",
        );
      }

      if (existingMembership) {
        const { data: updatedMembership, error } = await supabase
          .from("organization_memberships")
          .update({ role, ativo: true, invited_by: actor.userId })
          .eq("organization_id", body.organizationId)
          .eq("user_id", invitedUser.id)
          .eq("role", existingMembership.role)
          .eq("ativo", existingMembership.ativo)
          .select("user_id")
          .maybeSingle();
        if (error) throw error;
        if (!updatedMembership) {
          throw new HttpError(
            409,
            "O vínculo foi alterado. Atualize e tente novamente.",
          );
        }
      } else {
        const { error } = await supabase.from("organization_memberships")
          .insert({
            organization_id: body.organizationId,
            user_id: invitedUser.id,
            role,
            ativo: true,
            invited_by: actor.userId,
          });
        if (error?.code === "23505") {
          throw new HttpError(
            409,
            "O vínculo foi alterado. Atualize e tente novamente.",
          );
        }
        if (error) throw error;
      }

      await supabase.from("audit_logs").insert({
        organization_id: body.organizationId,
        action: "ORGANIZATION_USER_INVITED",
        entity_type: "organization_membership",
        entity_id: invitedUser.id,
        user_id: actor.userId,
        details: { email, role, invitationSent },
      });
      return json(req, { userId: invitedUser.id, invitationSent }, 201);
    }

    if (!body.userId) throw new HttpError(400, "Usuário obrigatório.");
    const { data: membership, error: membershipError } = await supabase
      .from("organization_memberships")
      .select("role, ativo")
      .eq("organization_id", body.organizationId)
      .eq("user_id", body.userId)
      .maybeSingle();
    if (membershipError || !membership) {
      throw new HttpError(404, "Vínculo não encontrado.");
    }

    if (body.action === "change-role") {
      if (!body.role || !allowedRoles.includes(body.role)) {
        throw new HttpError(400, "Perfil inválido.");
      }
      if (
        (membership.role === "owner" || body.role === "owner") &&
        actor.role !== "owner" && actor.role !== "platform_admin"
      ) {
        throw new HttpError(
          403,
          "Somente o proprietário pode alterar esse perfil.",
        );
      }
      if (
        membership.role === "owner" &&
        body.role !== "owner" &&
        await ownerCount(body.organizationId) <= 1
      ) {
        throw new HttpError(
          409,
          "A organização precisa manter ao menos um proprietário.",
        );
      }
      const { error } = await supabase
        .from("organization_memberships")
        .update({ role: body.role })
        .eq("organization_id", body.organizationId)
        .eq("user_id", body.userId);
      if (error) throw error;
      await audit(
        body.organizationId,
        actor.userId,
        "ORGANIZATION_ROLE_CHANGED",
        "organization_membership",
        body.userId,
        { previousRole: membership.role, role: body.role },
      );
      return json(req, { success: true });
    }

    if (body.action === "deactivate") {
      if (body.userId === actor.userId) {
        throw new HttpError(409, "Você não pode desativar seu próprio acesso.");
      }
      if (
        membership.role === "owner" &&
        await ownerCount(body.organizationId) <= 1
      ) {
        throw new HttpError(
          409,
          "A organização precisa manter ao menos um proprietário.",
        );
      }
      const { error } = await supabase
        .from("organization_memberships")
        .update({ ativo: false })
        .eq("organization_id", body.organizationId)
        .eq("user_id", body.userId);
      if (error) throw error;
      await audit(
        body.organizationId,
        actor.userId,
        "ORGANIZATION_USER_DEACTIVATED",
        "organization_membership",
        body.userId,
        { role: membership.role },
      );
      return json(req, { success: true });
    }

    throw new HttpError(400, "Ação inválida.");
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
