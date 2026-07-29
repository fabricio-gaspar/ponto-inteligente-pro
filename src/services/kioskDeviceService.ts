import { organizationStorageKey, requireActiveOrganizationId } from './organizationScope';

export interface KioskDeviceCredentials {
  publicId: string;
  secret: string;
}

const KEY = 'kiosk-device-credentials';

export function getKioskDeviceCredentials(): KioskDeviceCredentials | null {
  let organizationId: string;
  try {
    organizationId = requireActiveOrganizationId();
  } catch {
    return null;
  }
  const raw = sessionStorage.getItem(organizationStorageKey(KEY, organizationId));
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as KioskDeviceCredentials;
    return value.publicId && value.secret ? value : null;
  } catch {
    return null;
  }
}

export function activateKioskDevice(credentials: KioskDeviceCredentials): void {
  const organizationId = requireActiveOrganizationId();
  sessionStorage.setItem(
    organizationStorageKey(KEY, organizationId),
    JSON.stringify(credentials),
  );
}

export function deactivateKioskDevice(): void {
  let organizationId: string;
  try {
    organizationId = requireActiveOrganizationId();
  } catch {
    return;
  }
  sessionStorage.removeItem(organizationStorageKey(KEY, organizationId));
}

export function kioskDeviceHeaders(): Record<string, string> {
  const credentials = getKioskDeviceCredentials();
  return credentials
    ? {
        'x-device-id': credentials.publicId,
        'x-device-secret': credentials.secret,
      }
    : {};
}
