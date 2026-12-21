import { serviceClient } from "../_shared/access.ts";
import { validWebhookToken } from "../_shared/asaas.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Método não permitido.", { status: 405 });
  }
  if (
    !await validWebhookToken(
      req.headers.get("x-master-worker-token"),
      Deno.env.get("MASTER_WORKER_TOKEN"),
    )
  ) return new Response("Não autorizado.", { status: 401 });
  if (Deno.env.get("MASTER_AUTOMATIONS_ENABLED") !== "true") {
    return new Response("Automações desativadas.", { status: 503 });
  }
  const service = serviceClient();
  const billing = await service.rpc("master_run_billing_automation");
  const alerts = await service.rpc("master_run_operational_alerts");
  const holidays = await service.rpc("sync_fixed_holidays");
  if (billing.error || alerts.error || holidays.error) {
    return new Response("Não foi possível executar todas as tarefas.", {
      status: 500,
    });
  }
  return new Response(
    JSON.stringify({
      billing: billing.data,
      alerts: alerts.data,
      holidays: holidays.data,
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
});
