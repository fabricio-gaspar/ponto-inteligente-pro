import { serviceClient } from "./access.ts";
import { corsHeaders, HttpError } from "./http.ts";
export async function requireLiveUserSession(req: Request) {
  const token = req.headers.get("authorization")?.split(" ")[1];
  if (!token) throw new HttpError(401, "Sessão necessária.");
  const client = serviceClient();
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Sessão encerrada.");
  let sessionId: string;
  try {
    sessionId = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    ).session_id;
  } catch {
    throw new HttpError(401, "Sessão inválida.");
  }
  if (!sessionId) {
    throw new HttpError(401, "Sessão necessária para abrir documentos.");
  }
  const { data: live, error: sessionError } = await client.rpc(
    "is_active_auth_session",
    { p_session_id: sessionId },
  );
  if (sessionError || !live) throw new HttpError(401, "Sessão encerrada.");
}
export function fileResponse(req: Request, file: Blob, filename: string) {
  return new Response(file, {
    headers: {
      ...corsHeaders(req),
      "Content-Type": file.type || "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${
        encodeURIComponent(filename)
      }`,
      "Cache-Control": "no-store",
    },
  });
}
