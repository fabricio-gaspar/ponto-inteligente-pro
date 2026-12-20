export type MailSettings = {
  host: string; port: number; secure: boolean; username: string; password: string;
  from: string; appOrigin: string;
};
type Env = (key: string) => string | undefined;
const address = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/;
type Message = {to: string; from: string; subject: string; text: string; messageId: string};

export function smtpOptions(settings: MailSettings) {
  return {
    host: settings.host, port: settings.port, secure: settings.secure,
    requireTLS: !settings.secure, tls: {minVersion:'TLSv1.2' as const},
    auth: {user:settings.username,pass:settings.password},
    connectionTimeout: 15000, greetingTimeout: 10000, socketTimeout: 30000,
    disableFileAccess: true, disableUrlAccess: true,
  };
}

export async function sendSmtpMessage(message: Message, transport: {
  sendMail: (message: Message) => Promise<{accepted: unknown[]; rejected: unknown[]}>;
  close: () => void;
}): Promise<boolean> {
  try {
    const result = await transport.sendMail(message);
    return result.accepted.length === 1 && result.rejected.length === 0 &&
      String(result.accepted[0]).toLowerCase() === message.to.toLowerCase();
  } finally { transport.close(); }
}

export function contractMailSettings(env: Env): MailSettings | null {
  const host = env('CONTRACT_SMTP_HOST') || '';
  const portText = env('CONTRACT_SMTP_PORT') || '';
  const mode = env('CONTRACT_SMTP_TLS') || '';
  const username = env('CONTRACT_SMTP_USER') || '';
  const password = env('CONTRACT_SMTP_PASSWORD') || '';
  const from = env('CONTRACT_SMTP_FROM') || '';
  const origin = env('CONTRACT_APP_ORIGIN') || '';
  let appOrigin: string;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    appOrigin = url.origin;
  } catch { return null; }
  const port = Number(portText);
  if (!/^[a-z0-9.-]+$/i.test(host) || !/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535 ||
      !['implicit','starttls'].includes(mode) || !username || !password || /[\r\n]/.test(username) || !address.test(from)) return null;
  return {host,port,secure:mode === 'implicit',username,password,from,appOrigin};
}

type Claim = {id: string; lease_id: string} | {empty: true};
type Begin = {status: 'sending'; email: string; id: string} | {status: 'stale' | 'cancelled'};
type Dependencies = {
  claim: () => Promise<Claim>;
  begin: (id: string, lease: string) => Promise<Begin>;
  finish: (id: string, lease: string, accepted: boolean) => Promise<boolean>;
  send: (message: Message) => Promise<boolean>;
};

// A failed finish is never followed by another send: the expired lease becomes uncertain.
export async function processContractNotification(settings: MailSettings, deps: Dependencies): Promise<string> {
  const claim = await deps.claim();
  if ('empty' in claim) return 'empty';
  const item = await deps.begin(claim.id, claim.lease_id);
  if (item.status !== 'sending') return item.status;
  let accepted: boolean;
  try {
    if (item.id !== claim.id || !address.test(item.email) || item.email.length > 254) throw new Error('invalid recipient');
    accepted = await deps.send({
      to: item.email, from: settings.from, subject: 'Contrato disponível no WF Ponto',
      text: `Acesse sua conta, selecione a organização e consulte seus contratos em Minha assinatura:\n${settings.appOrigin}/#/config/minha-assinatura\n`,
      messageId: `<contract-${claim.id}@notification.invalid>`,
    });
  } catch { accepted = false; }
  if (!await deps.finish(claim.id, claim.lease_id, accepted)) throw new Error('Could not record outcome');
  return accepted ? 'smtp_accepted' : 'uncertain';
}

export async function handleContractNotificationRequest(req: Request, env: Env, deps: {
  authorized: (received: string | null, configured: string | undefined) => Promise<boolean>;
  process: (settings: MailSettings) => Promise<string>;
}): Promise<Response> {
  const reply = (status: number, text: string) => new Response(text, {status, headers:{'Cache-Control':'no-store'}});
  if (req.method !== 'POST') return reply(405, 'Método não permitido.');
  if (!await deps.authorized(req.headers.get('x-contract-worker-token'), env('CONTRACT_WORKER_TOKEN'))) return reply(401, 'Não autorizado.');
  if (env('CONTRACT_SMTP_ENABLED') !== 'true') return reply(503, 'Processamento desativado.');
  const settings = contractMailSettings(env);
  if (!settings) return reply(503, 'Configuração incompleta.');
  try { return reply(200, await deps.process(settings)); }
  catch { return reply(500, 'Não foi possível concluir o processamento.'); }
}
