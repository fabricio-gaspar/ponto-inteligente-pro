import type { Employee, Punch, SyncStatus } from '@/types';
import {
  organizationStorageKey,
  requireActiveOrganizationId,
} from '@/services/organizationScope';

const DB_NAME = 'PontoWebProDB';
const DB_VERSION = 2;

interface EncryptedValue {
  iv: number[];
  data: number[];
}

type StoredEmployee = Omit<Employee, 'foto_base64'> & {
  organization_id: string;
  encrypted_photo?: EncryptedValue;
};

let databasePromise: Promise<IDBDatabase> | null = null;

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export function initDB(): Promise<IDBDatabase> {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const database = request.result;
      const oldVersion = (event as IDBVersionChangeEvent).oldVersion;

      const punchStore = database.objectStoreNames.contains('punches')
        ? request.transaction!.objectStore('punches')
        : database.createObjectStore('punches', { keyPath: 'id' });
      const employeeStore = database.objectStoreNames.contains('employees')
        ? request.transaction!.objectStore('employees')
        : database.createObjectStore('employees', { keyPath: 'id' });
      const configStore = database.objectStoreNames.contains('config')
        ? request.transaction!.objectStore('config')
        : database.createObjectStore('config', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('keys')) {
        database.createObjectStore('keys', { keyPath: 'key' });
      }

      // Version 1 used globally unique CPF/matricula and stored raw facial photos.
      // Purging it is mandatory to prevent tenant crossover and remove plaintext.
      if (oldVersion < 2) {
        punchStore.clear();
        employeeStore.clear();
        configStore.clear();
        for (const index of [...punchStore.indexNames]) punchStore.deleteIndex(index);
        for (const index of [...employeeStore.indexNames]) employeeStore.deleteIndex(index);
      }

      if (!punchStore.indexNames.contains('organization_id')) {
        punchStore.createIndex('organization_id', 'organization_id');
      }
      if (!punchStore.indexNames.contains('employee_id')) {
        punchStore.createIndex('employee_id', 'employee_id');
      }
      if (!punchStore.indexNames.contains('synced')) {
        punchStore.createIndex('synced', 'synced');
      }
      if (!punchStore.indexNames.contains('timestamp')) {
        punchStore.createIndex('timestamp', 'timestamp');
      }
      if (!employeeStore.indexNames.contains('organization_matricula')) {
        employeeStore.createIndex(
          'organization_matricula',
          ['organization_id', 'matricula'],
          { unique: true },
        );
      }
      if (!employeeStore.indexNames.contains('organization_cpf')) {
        employeeStore.createIndex(
          'organization_cpf',
          ['organization_id', 'cpf'],
          { unique: true },
        );
      }
    };
  });
  return databasePromise;
}

async function encryptionKey(organizationId: string): Promise<CryptoKey> {
  const database = await initDB();
  const keyName = `facial-cache:${organizationId}`;
  const readTransaction = database.transaction('keys', 'readonly');
  const existing = await requestResult<{ key: string; value: CryptoKey } | undefined>(
    readTransaction.objectStore('keys').get(keyName),
  );
  if (existing?.value) return existing.value;

  const generated = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
  const writeTransaction = database.transaction('keys', 'readwrite');
  writeTransaction.objectStore('keys').put({ key: keyName, value: generated });
  await transactionComplete(writeTransaction);
  return generated;
}

async function encryptPhoto(value: string, organizationId: string): Promise<EncryptedValue> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await encryptionKey(organizationId),
    new TextEncoder().encode(value),
  );
  return {
    iv: [...iv],
    data: [...new Uint8Array(encrypted)],
  };
}

async function decryptPhoto(
  encrypted: EncryptedValue | undefined,
  organizationId: string,
): Promise<string | undefined> {
  if (!encrypted) return undefined;
  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(encrypted.iv) },
      await encryptionKey(organizationId),
      new Uint8Array(encrypted.data),
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return undefined;
  }
}

async function hydrateEmployee(stored: StoredEmployee): Promise<Employee> {
  return {
    ...stored,
    foto_base64: await decryptPhoto(stored.encrypted_photo, stored.organization_id),
  };
}

export async function savePunch(punch: Punch): Promise<void> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const transaction = database.transaction('punches', 'readwrite');
  transaction.objectStore('punches').put({
    ...punch,
    organization_id: organizationId,
  });
  await transactionComplete(transaction);
}

export async function getUnsyncedPunches(): Promise<Punch[]> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const transaction = database.transaction('punches', 'readonly');
  const values = await requestResult<Punch[]>(
    transaction.objectStore('punches').index('organization_id').getAll(organizationId),
  );
  return values.filter((punch) => !punch.synced);
}

export async function markPunchesSynced(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const transaction = database.transaction('punches', 'readwrite');
  const store = transaction.objectStore('punches');
  for (const id of ids) {
    const punch = await requestResult<Punch | undefined>(store.get(id));
    if (punch?.organization_id === organizationId) {
      store.put({ ...punch, synced: true });
    }
  }
  await transactionComplete(transaction);
}

/** Replace pending local identity with the server's NSR/hash in one transaction. */
export async function reconcileSyncedPunch(localId: string, serverPunch: Punch): Promise<void> {
  const organizationId = requireActiveOrganizationId();
  if (serverPunch.organization_id !== organizationId || !serverPunch.synced) {
    throw new Error('Confirmação de outra organização ou sem sincronização.');
  }
  const database = await initDB();
  const transaction = database.transaction('punches', 'readwrite');
  const store = transaction.objectStore('punches');
  const local = await requestResult<Punch | undefined>(store.get(localId));
  if (!local || local.organization_id !== organizationId ||
      local.employee_id !== serverPunch.employee_id ||
      (local.idempotency_key || local.id) !== serverPunch.idempotency_key) {
    transaction.abort();
    throw new Error('A confirmação não corresponde à marcação pendente.');
  }
  if (localId !== serverPunch.id) store.delete(localId);
  store.put(serverPunch);
  await transactionComplete(transaction);
}

export async function cacheEmployee(employee: Employee): Promise<void> {
  const organizationId = requireActiveOrganizationId();
  if (employee.organization_id && employee.organization_id !== organizationId) {
    throw new Error('Tentativa de armazenar funcionário de outra organização.');
  }
  const { foto_base64: photo, ...safeEmployee } = employee;
  const stored: StoredEmployee = {
    ...safeEmployee,
    organization_id: organizationId,
    ...(photo ? { encrypted_photo: await encryptPhoto(photo, organizationId) } : {}),
  };
  const database = await initDB();
  const transaction = database.transaction('employees', 'readwrite');
  transaction.objectStore('employees').put(stored);
  await transactionComplete(transaction);
}

export async function replaceCachedEmployees(employees: Employee[]): Promise<number> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const currentTransaction = database.transaction('employees', 'readonly');
  const current = await requestResult<StoredEmployee[]>(
    currentTransaction.objectStore('employees').getAll(),
  );
  const clearTransaction = database.transaction('employees', 'readwrite');
  const store = clearTransaction.objectStore('employees');
  for (const employee of current) {
    if (employee.organization_id === organizationId) store.delete(employee.id);
  }
  await transactionComplete(clearTransaction);
  for (const employee of employees) await cacheEmployee(employee);
  return employees.length;
}

export async function getEmployeeByMatricula(matricula: string): Promise<Employee | null> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const transaction = database.transaction('employees', 'readonly');
  const stored = await requestResult<StoredEmployee | undefined>(
    transaction
      .objectStore('employees')
      .index('organization_matricula')
      .get([organizationId, matricula]),
  );
  return stored ? hydrateEmployee(stored) : null;
}

export async function getEmployeeByCPF(cpf: string): Promise<Employee | null> {
  const organizationId = requireActiveOrganizationId();
  const normalized = cpf.replace(/\D/g, '');
  const database = await initDB();
  const transaction = database.transaction('employees', 'readonly');
  const stored = await requestResult<StoredEmployee | undefined>(
    transaction
      .objectStore('employees')
      .index('organization_cpf')
      .get([organizationId, normalized]),
  );
  return stored ? hydrateEmployee(stored) : null;
}

export async function getAllCachedEmployees(): Promise<Employee[]> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const transaction = database.transaction('employees', 'readonly');
  const stored = await requestResult<StoredEmployee[]>(
    transaction.objectStore('employees').getAll(),
  );
  return Promise.all(
    stored
      .filter((employee) => employee.organization_id === organizationId)
      .map(hydrateEmployee),
  );
}

export async function getCachedFacialEmployees(): Promise<Employee[]> {
  const employees = await getAllCachedEmployees();
  return employees.filter((employee) =>
    employee.facial_enabled && employee.ativo && employee.foto_base64);
}

export async function getTodayPunches(employeeId: string): Promise<Punch[]> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const today = new Date().toISOString().slice(0, 10);
  const transaction = database.transaction('punches', 'readonly');
  const punches = await requestResult<Punch[]>(
    transaction.objectStore('punches').index('employee_id').getAll(employeeId),
  );
  return punches
    .filter((punch) =>
      punch.organization_id === organizationId && punch.timestamp.startsWith(today))
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

export async function getAllTodayPunches(): Promise<Punch[]> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const today = new Date().toISOString().slice(0, 10);
  const transaction = database.transaction('punches', 'readonly');
  const punches = await requestResult<Punch[]>(
    transaction.objectStore('punches').index('organization_id').getAll(organizationId),
  );
  return punches
    .filter((punch) => punch.timestamp.startsWith(today))
    .sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

export async function saveConfig(key: string, value: unknown): Promise<void> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const transaction = database.transaction('config', 'readwrite');
  transaction.objectStore('config').put({
    key: organizationStorageKey(key, organizationId),
    value,
  });
  await transactionComplete(transaction);
}

export async function getConfig<T>(key: string): Promise<T | null> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const transaction = database.transaction('config', 'readonly');
  const stored = await requestResult<{ key: string; value: T } | undefined>(
    transaction.objectStore('config').get(organizationStorageKey(key, organizationId)),
  );
  return stored?.value ?? null;
}

export async function getSyncStatus(): Promise<SyncStatus> {
  const organizationId = requireActiveOrganizationId();
  const unsynced = await getUnsyncedPunches();
  const lastSync = localStorage.getItem(
    organizationStorageKey('last-sync-time', organizationId),
  );
  return {
    pending: unsynced.length,
    lastSync: lastSync || undefined,
    isOnline: navigator.onLine,
  };
}

export async function cleanupOldData(): Promise<number> {
  const organizationId = requireActiveOrganizationId();
  const database = await initDB();
  const cutoff = new Date();
  cutoff.setFullYear(cutoff.getFullYear() - 5);
  const transaction = database.transaction('punches', 'readwrite');
  const store = transaction.objectStore('punches');
  const punches = await requestResult<Punch[]>(
    store.index('organization_id').getAll(organizationId),
  );
  let deleted = 0;
  for (const punch of punches) {
    if (punch.synced && punch.timestamp < cutoff.toISOString()) {
      store.delete(punch.id);
      deleted += 1;
    }
  }
  await transactionComplete(transaction);
  return deleted;
}
