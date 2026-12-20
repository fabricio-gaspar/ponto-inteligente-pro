import { resolvePontoHost } from './tenantHostname';

/** Links identify an organization. Access still requires a user or device credential. */
export function validTenantSlug(value: string | undefined): value is string {
  return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80;
}

export function tenantPath(slug: string, portal: 'gestao' | 'quiosque'): string {
  if (!validTenantSlug(slug)) throw new Error('Identificador da empresa inválido.');
  return portal === 'gestao' ? `/empresa/${slug}` : `/quiosque/${slug}`;
}

export function tenantUrl(slug: string, portal: 'gestao' | 'quiosque', origin?: string): string {
  const path = tenantPath(slug, portal);
  if (!origin && ['master', 'organization'].includes(resolvePontoHost(window.location.hostname).kind) &&
      resolvePontoHost(`${slug}.wfponto.com.br`).kind === 'organization') {
    return `https://${slug}.wfponto.com.br/#${path}`;
  }
  return `${origin || window.location.origin}/#${path}`;
}
