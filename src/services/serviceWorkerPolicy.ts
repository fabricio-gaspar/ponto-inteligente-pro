/** Built previews can be production builds; mode alone is not sufficient. */
export function allowApplicationWorker(hostname: string, search: string, embedded: boolean): boolean {
  const host = hostname.toLowerCase();
  if (embedded || new URLSearchParams(search).get('sw') === 'off') return false;
  if (/(^|\.)lovableproject(-dev)?\.com$/.test(host) || /(^|\.)beta\.lovable\.dev$/.test(host)) return false;
  const platformDomain = /\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host);
  const label = host.split('.')[0];
  if (platformDomain && (/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label))) return false;
  return true;
}