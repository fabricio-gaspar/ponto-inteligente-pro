/** Preserve an explicit browser-specific name while replacing the old default. */
export function companyDisplayName(localName: string | null | undefined, brandName: string | null | undefined, organizationName: string | null | undefined): string {
  const local = localName?.trim();
  if (local && !/^(?:PontoWeb Pro|WF Ponto)$/i.test(local)) return local;
  return brandName?.trim() || organizationName?.trim() || 'WF Ponto';
}
