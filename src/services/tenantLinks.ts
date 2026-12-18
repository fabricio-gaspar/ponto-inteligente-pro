/** Links identify an organization; access still requires a user or device credential. */
export function validTenantSlug(value: string | undefined): value is string {
  return typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80;
}

export function tenantPath(slug: string, portal: 'gestao' | 'quiosque'): string {
  if (!validTenantSlug(slug)) throw new Error('Identificador da empresa inválido.');
  return portal === 'gestao' ? `/empresa/${slug}` : `/quiosque/${slug}`;
}

export function tenantUrl(slug: string, portal: 'gestao' | 'quiosque', origin = window.location.origin): string {
  return `${origin}/#${tenantPath(slug, portal)}`;
}
