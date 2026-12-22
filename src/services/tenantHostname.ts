export type PontoHost =
  | { kind: 'site' }
  | { kind: 'master' }
  | { kind: 'organization'; slug: string }
  | { kind: 'kiosk'; slug: string }
  | { kind: 'legacy' }
  | { kind: 'unknown' };

const DOMAIN = 'wfponto.com.br';
const RESERVED = new Set(['www', 'api', 'admin', 'mail', 'app', 'status', 'master']);
const KIOSK_SUFFIX = '-quiosque';

/** Public names must leave room for the kiosk suffix within the DNS label limit. */
export function validPublicTenantSlug(slug: string): boolean {
  return slug.length <= 63 - KIOSK_SUFFIX.length &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
    !RESERVED.has(slug) && !slug.endsWith(KIOSK_SUFFIX);
}

// The hostname selects a presentation context only. Authorization remains on the server.
export function resolvePontoHost(hostname: string): PontoHost {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host === DOMAIN || host === `www.${DOMAIN}`) return { kind: 'site' };
  if (host === `master.${DOMAIN}`) return { kind: 'master' };
  if (host === 'ponto.wfdigital.com.br' || host === 'localhost' || host === '127.0.0.1') return { kind: 'legacy' };
  const suffix = `.${DOMAIN}`;
  if (!host.endsWith(suffix)) return { kind: 'unknown' };
  const label = host.slice(0, -suffix.length);
  if (label.endsWith(KIOSK_SUFFIX)) {
    const slug = label.slice(0, -KIOSK_SUFFIX.length);
    return validPublicTenantSlug(slug) ? { kind: 'kiosk', slug } : { kind: 'unknown' };
  }
  // Existing management links are kept even if an old label cannot fit a kiosk suffix.
  if (RESERVED.has(label) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(label) || label.length > 63) return { kind: 'unknown' };
  return { kind: 'organization', slug: label };
}

/** Device cookies must be issued and read on the kiosk's own HTTPS origin. */
export function terminalApiUrl(hostname: string, origin: string, configuredUrl: string): string {
  const host = resolvePontoHost(hostname);
  return (host.kind === 'site' || host.kind === 'master' || host.kind === 'organization' || host.kind === 'kiosk') && origin.startsWith('https://')
    ? origin : configuredUrl;
}

/** A API pública usa a origem do painel para manter cookies e políticas de conexão locais. */
export function browserApiUrl(configuredUrl: string): string {
  if (typeof window === 'undefined') return configuredUrl;
  return terminalApiUrl(window.location.hostname, window.location.origin, configuredUrl);
}

/** Mantém a chave de sessão usada antes da mudança de origem da API. */
export function configuredAuthStorageKey(configuredUrl: string): string {
  return `sb-${new URL(configuredUrl).hostname.split('.')[0]}-auth-token`;
}
