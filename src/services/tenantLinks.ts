import { resolvePontoHost, validPublicTenantSlug } from './tenantHostname';

/** Suggested identifier leaves room for the kiosk domain suffix. */
export function suggestTenantSlug(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 54).replace(/-+$/, '');
}

/** Legacy routes still accept existing internal identifiers. */
export function validTenantSlug(value: string | undefined): value is string {
  return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80;
}

export function tenantPath(slug: string, portal: 'gestao' | 'quiosque'): string {
  if (!validTenantSlug(slug)) throw new Error('Identificador da empresa inválido.');
  return portal === 'gestao' ? `/empresa/${slug}` : `/quiosque/${slug}`;
}

export function tenantUrl(slug: string, portal: 'gestao' | 'quiosque', origin?: string): string {
  const path = tenantPath(slug, portal);
  const host = resolvePontoHost(window.location.hostname);
  if (!origin && ['site', 'master', 'organization', 'kiosk'].includes(host.kind) && validPublicTenantSlug(slug)) {
    return `https://${slug}${portal === 'quiosque' ? '-quiosque' : ''}.wfponto.com.br/`;
  }
  return `${origin || window.location.origin}/#${path}`;
}

/** Use the dedicated kiosk host on the new platform while preserving legacy shortcuts. */
export function kioskNavigationTarget(slug?: string | null, domainSlug?: string | null): string {
  const name = domainSlug || slug;
  const host = resolvePontoHost(window.location.hostname);
  if (!name || !validPublicTenantSlug(name) || !['site', 'master', 'organization', 'kiosk'].includes(host.kind)) return '/terminal';
  return tenantUrl(name, 'quiosque');
}
