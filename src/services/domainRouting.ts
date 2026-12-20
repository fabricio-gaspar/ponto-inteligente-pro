import { resolvePontoHost } from './tenantHostname';

/** HashRouter destinations for a fresh visit to each public host. */
export function domainLanding(hostname: string): string | null {
  const host = resolvePontoHost(hostname);
  if (host.kind === 'site') return null;
  if (host.kind === 'master') return '/master';
  if (host.kind === 'kiosk') return '/terminal';
  if (host.kind === 'organization') return `/empresa/${host.slug}`;
  return '/dashboard';
}

/** Keep old master bookmarks without retaining the master UI on another public host. */
export function masterRedirectUrl(hostname: string, path: string, search = ''): string | null {
  if (resolvePontoHost(hostname).kind === 'master' || ['localhost', '127.0.0.1'].includes(hostname)) return null;
  return `https://master.wfponto.com.br/#${path}${search}`;
}
