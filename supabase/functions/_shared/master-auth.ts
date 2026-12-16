import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2";
import { HttpError } from "./http.ts";

/** Validate both the access token and the independent platform permission. */
export async function authorizeMaster(
  req: Request,
  permission: string,
): Promise<{ userId: string; client: SupabaseClient }> {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)
    ?.[1];
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!token) throw new HttpError(401, "Autenticação necessária.");
  if (!url || !anon) {
    throw new HttpError(500, "Configuração do backend incompleta.");
  }
  const client = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: auth, error: authError } = await client.auth.getUser(token);
  if (authError || !auth.user) {
    throw new HttpError(401, "Sessão inválida ou expirada.");
  }
  const { data: session, error } = await client.rpc("master_saas", {
    p_action: "session",
    p_payload: {},
  });
  const permissions =
    session && typeof session === "object" && Array.isArray(session.permissions)
      ? session.permissions
      : [];
  if (
    error || (!permissions.includes("*") && !permissions.includes(permission))
  ) {
    throw new HttpError(403, "Sem permissão para esta operação.");
  }
  return { userId: auth.user.id, client };
}
