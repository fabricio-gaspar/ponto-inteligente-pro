/** Mirrors the database guard: a later or simultaneous revocation invalidates an acceptance. */
export function isBiometricConsentCurrent(acceptedAt?: string | null, revokedAt?: string | null): boolean {
  if (!acceptedAt) return false;
  const accepted = Date.parse(acceptedAt);
  if (!Number.isFinite(accepted)) return false;
  if (!revokedAt) return true;
  const revoked = Date.parse(revokedAt);
  return Number.isFinite(revoked) && accepted > revoked;
}
