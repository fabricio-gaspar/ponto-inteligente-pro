import { supabase } from '@/integrations/supabase/client';
import { getUnsyncedPunches, markPunchesSynced, initDB } from './offlineStorage';
import { Punch } from '../types';
import { buildSignedBiometricProof } from './biometricProof';

let syncInterval: ReturnType<typeof setInterval> | null = null;
let isSyncing = false;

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
        // Check if already exists on server (by hash to avoid duplicates)
        const { data: existing } = await supabase
          .from('punches')
          .select('id')
          .eq('hash', punch.hash)
          .maybeSingle();

        if (existing) {
          // Already on server, just mark as synced locally
          syncedIds.push(punch.id);
          continue;
        }

        // Insert to server
        const biometricProof = await buildSignedBiometricProof({ employeeId: punch.employee_id, timestamp: punch.timestamp, punchType: punch.type, deviceId: punch.device_id });
        const { error } = await supabase.from('punches').insert({
          employee_id: punch.employee_id,
          timestamp: punch.timestamp,
          type: punch.type,
          lat: punch.lat ?? null,
          lng: punch.lng ?? null,
          hash: punch.hash,
          foto_base64: punch.foto_base64 ?? null,
          synced: true,
          device_id: punch.device_id ?? null,
          biometric_proof: biometricProof,
        });

        if (error) {
          // If unique constraint violation, mark as synced anyway
          if (error.code === '23505') {
            syncedIds.push(punch.id);
          } else {
            console.error(`Failed to sync punch ${punch.id}:`, error);
          }
        } else {
          syncedIds.push(punch.id);
        }
      } catch (err) {
        console.error(`Error syncing punch ${punch.id}:`, err);
      }
    }

    if (syncedIds.length > 0) {
      await markPunchesSynced(syncedIds);
      localStorage.setItem('lastSyncTime', new Date().toISOString());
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
export const startSyncLoop = (onSyncComplete?: (count: number) => void): void => {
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
  cacheAllEmployees().then((count) => {
    if (count > 0) console.log(`[Sync] Refreshed ${count} employees on reconnect`);
  });
};

/**
 * Cache all active employees from Supabase into IndexedDB for offline use.
 */
export const cacheAllEmployees = async (): Promise<number> => {
  try {
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('ativo', true);

    if (error) throw error;

    const db = await initDB();
    const tx = db.transaction(['employees'], 'readwrite');
    const store = tx.objectStore('employees');

    let cached = 0;
    for (const emp of (data || [])) {
      store.put(emp);
      cached++;
    }

    return cached;
  } catch (err) {
    console.error('Failed to cache employees:', err);
    return 0;
  }
};
