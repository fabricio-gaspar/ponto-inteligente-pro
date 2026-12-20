export type PontoHost =
  | { kind: 'master' }
  | { kind: 'organization'; slug: string }
  | { kind: 'legacy' }
  | { kind: 'unknown' };

const DOMAIN = 'wfponto.com.br';
const RESERVED = new Set(['www', 'api', 'admin', 'mail', 'app', 'status']);

// The hostname selects a presentation context only. Authorization remains on the server.
export function resolvePontoHost(hostname: string): PontoHost {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host === DOMAIN) return { kind: 'master' };
  if (host === 'ponto.wfdigital.com.br' || host === 'localhost' || host === '127.0.0.1') {
    return { kind: 'legacy' };
  }
  const suffix = `.${DOMAIN}`;
  if (!host.endsWith(suffix)) return { kind: 'unknown' };
  const slug = host.slice(0, -suffix.length);
  if (RESERVED.has(slug) || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) {
    return { kind: 'unknown' };
  }
  return { kind: 'organization', slug };
}

/** Device cookies must be issued and read on the kiosk's own HTTPS origin. */
export function terminalApiUrl(hostname: string, origin: string, configuredUrl: string): string {
  const host = resolvePontoHost(hostname);
  return (host.kind === 'master' || host.kind === 'organization') && origin.startsWith('https://')
    ? origin
    : configuredUrl;
}
