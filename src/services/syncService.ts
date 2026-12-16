import { supabase } from '@/integrations/supabase/client';
import {
  getUnsyncedPunches,
  markPunchesSynced,
  replaceCachedEmployees,
} from './offlineStorage';
import { requireActiveOrganizationId, organizationStorageKey } from './organizationScope';
import { recordSecurePunch } from './securePunchService';

let syncInterval: ReturnType<typeof setInterval> | null = null;
let isSyncing = false;
let refreshEmployeesOnReconnect = true;

/**
 * Attempts to sync all unsynced punches from IndexedDB to the server.
 * Returns the number of successfully synced punches.
 */
export const syncPendingPunches = async (): Promise<number> => {
  if (isSyncing || !navigator.onLine) return 0;
  isSyncing = true;

  try {
    const unsynced = await getUnsyncedPunches();
    if (unsynced.length === 0) return 0;

    const syncedIds: string[] = [];

    for (const punch of unsynced) {
      try {
        await recordSecurePunch({
          employeeId: punch.employee_id,
          type: punch.type,
          capturedAt: punch.timestamp,
          latitude: punch.lat,
          longitude: punch.lng,
          source: 'offline',
          idempotencyKey: punch.idempotency_key || punch.id,
        });
        syncedIds.push(punch.id);
      } catch (err) {
        console.error(`Error syncing punch ${punch.id}:`, err);
      }
    }

    if (syncedIds.length > 0) {
      await markPunchesSynced(syncedIds);
      const organizationId = requireActiveOrganizationId();
      localStorage.setItem(
        organizationStorageKey('last-sync-time', organizationId),
        new Date().toISOString(),
      );
    }

    return syncedIds.length;
  } catch (err) {
    console.error('Sync error:', err);
    return 0;
  } finally {
    isSyncing = false;
  }
};

/**
 * Starts the background sync loop (runs every 30 seconds).
 */
export const startSyncLoop = (
  onSyncComplete?: (count: number) => void,
  options?: { refreshEmployees?: boolean },
): void => {
  refreshEmployeesOnReconnect = options?.refreshEmployees ?? true;
  if (syncInterval) return; // Already running

  const runSync = async () => {
    if (!navigator.onLine) return;
    const count = await syncPendingPunches();
    if (count > 0 && onSyncComplete) {
      onSyncComplete(count);
    }
  };

  // Run immediately, then every 30s
  runSync();
  syncInterval = setInterval(runSync, 30000);

  // Auto-sync when connection is restored
  window.addEventListener('online', handleOnlineEvent);
};

/**
 * Stops the background sync loop and removes the online listener.
 */
export const stopSyncLoop = (): void => {
  if (syncInterval) {
    clearInterval(syncInterval);
    syncInterval = null;
  }
  window.removeEventListener('online', handleOnlineEvent);
};

/** Handler for the 'online' event — syncs immediately when connection returns */
const handleOnlineEvent = () => {
  console.log('[Sync] Connection restored, syncing immediately...');
  syncPendingPunches().then((count) => {
    if (count > 0) console.log(`[Sync] Synced ${count} punches on reconnect`);
  });
  if (refreshEmployeesOnReconnect) {
    cacheAllEmployees().then((count) => {
      if (count > 0) console.log(`[Sync] Refreshed ${count} employees on reconnect`);
    });
  }
};

/**
 * Cache all active employees from Supabase into IndexedDB for offline use.
 */
export const cacheAllEmployees = async (): Promise<number> => {
  try {
    const organizationId = requireActiveOrganizationId();
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('ativo', true);

    if (error) throw error;
    return replaceCachedEmployees(data || []);
  } catch (err) {
    console.error('Failed to cache employees:', err);
    return 0;
  }
};
