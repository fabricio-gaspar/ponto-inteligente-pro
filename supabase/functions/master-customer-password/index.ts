import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "npm:zod@4.6.6";
import { executePasswordReset } from "./workflow.ts";
import { authorizeMaster } from "../_shared/master-auth.ts";
import { serviceClient } from "../_shared/access.ts";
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
      email: z.string().email().max(254),
      reason: z.string().trim().min(5).max(500),
      currentPassword: z.string().min(1).max(1024),
      newPassword: z.string().min(10).max(1024),
    }).strict().safeParse(await req.json());
    if (
      !parsed.success ||
      new TextEncoder().encode(parsed.data?.newPassword || "").length > 72
    ) {
      throw new HttpError(
        400,
        "Confira os dados e informe uma senha de 10 caracteres a 72 bytes.",
      );
    }
    const { client, userId } = await authorizeMaster(req, "customers.access");
    const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)
      ?.[1];
    const { data: current } = await client.auth.getUser(token);
    if (!current.user?.email) throw new HttpError(401, "Sessão inválida.");
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    if (!url || !anon) throw new HttpError(500, "Configuração incompleta.");
    const verifier = createClient(url, anon, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const service = serviceClient();
    const result = await executePasswordReset({
      verify: async () => {
        const checked = await verifier.auth.signInWithPassword({
          email: current.user!.email!,
          password: parsed.data.currentPassword,
        });
        if (checked.error || checked.data.user?.id !== userId) return false;
        await verifier.auth.signOut({ scope: "local" });
        return true;
      },
      prepare: async () => {
        const { data, error } = await client.rpc(
          "master_customer_password_prepare",
          {
            p_organization_id: parsed.data.organizationId,
            p_email: parsed.data.email.trim(),
            p_reason: parsed.data.reason,
          },
        );
        return !error && typeof data === "string" ? data : null;
      },
      update: async (target) => {
        const { error } = await service.auth.admin.updateUserById(target, {
          password: parsed.data.newPassword,
        });
        return !error;
      },
      audit: async (target, success) => {
        const { error } = await service.rpc(
          "master_customer_password_audit_result",
          {
            p_actor: userId,
            p_target: target,
            p_organization_id: parsed.data.organizationId,
            p_success: success,
          },
        );
        if (error) {
          console.error(
            "Não foi possível registrar o resultado da alteração de senha.",
          );
        }
        return !error;
      },
    });
    return json(req, result);
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
