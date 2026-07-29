const ACTIVE_ORGANIZATION_KEY = 'ponto:active-organization';

function scopedKey(userId?: string): string {
  return userId
    ? `${ACTIVE_ORGANIZATION_KEY}:${userId}`
    : ACTIVE_ORGANIZATION_KEY;
}

export function getActiveOrganizationId(userId?: string): string | null {
  return localStorage.getItem(scopedKey(userId))
    || localStorage.getItem(ACTIVE_ORGANIZATION_KEY);
}

export function setActiveOrganizationId(
  organizationId: string | null,
  userId?: string,
): void {
  const key = scopedKey(userId);
  if (organizationId) {
    localStorage.setItem(key, organizationId);
    localStorage.setItem(ACTIVE_ORGANIZATION_KEY, organizationId);
  } else {
    localStorage.removeItem(key);
    if (!userId) localStorage.removeItem(ACTIVE_ORGANIZATION_KEY);
  }
}

export function requireActiveOrganizationId(): string {
  const organizationId = getActiveOrganizationId();
  if (!organizationId) {
    throw new Error('Nenhuma organização ativa foi selecionada.');
  }
  return organizationId;
}

export function organizationStorageKey(
  base: string,
  organizationId = requireActiveOrganizationId(),
): string {
  return `${base}:${organizationId}`;
}
