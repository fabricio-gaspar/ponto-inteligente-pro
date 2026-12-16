import { authorizeMaster } from '../_shared/master-auth.ts';
import { checkAsaasSandbox } from '../_shared/asaas.ts';
import { errorResponse, handlePreflight, HttpError, json, requirePost } from '../_shared/http.ts';

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  try {
    requirePost(req);
    const body = await req.json() as { action?: string };
    if (body.action !== 'status' && body.action !== 'check_sandbox') throw new HttpError(400, 'Ação inválida.');
    await authorizeMaster(req, body.action === 'status' ? 'integrations.read' : 'integrations.manage');
    const key = Deno.env.get('ASAAS_SANDBOX_API_KEY');
    if (body.action === 'status') return json(req, { sandboxConfigured: Boolean(key), webhookConfigured: Boolean(Deno.env.get('ASAAS_WEBHOOK_AUTH_TOKEN')), state: key ? 'configured_not_verified' : 'not_configured' });
    return json(req, await checkAsaasSandbox(key));
  } catch (cause) { return errorResponse(req, cause); }
});
