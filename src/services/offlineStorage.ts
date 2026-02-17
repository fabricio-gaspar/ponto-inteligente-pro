import { Punch, Employee, SyncStatus } from '../types';

const DB_NAME = 'PontoWebProDB';
const DB_VERSION = 1;

let db: IDBDatabase | null = null;

/**
 * Inicializa o IndexedDB
 */
export const initDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    if (db) {
      resolve(db);
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);
    
    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const database = (event.target as IDBOpenDBRequest).result;

      // Store para batidas pendentes de sincronização
      if (!database.objectStoreNames.contains('punches')) {
        const punchStore = database.createObjectStore('punches', { keyPath: 'id' });
        punchStore.createIndex('employee_id', 'employee_id', { unique: false });
        punchStore.createIndex('synced', 'synced', { unique: false });
        punchStore.createIndex('timestamp', 'timestamp', { unique: false });
      }

      // Store para cache de funcionários (modo offline)
      if (!database.objectStoreNames.contains('employees')) {
        const empStore = database.createObjectStore('employees', { keyPath: 'id' });
        empStore.createIndex('matricula', 'matricula', { unique: true });
        empStore.createIndex('cpf', 'cpf', { unique: true });
      }

      // Store para configurações locais
      if (!database.objectStoreNames.contains('config')) {
        database.createObjectStore('config', { keyPath: 'key' });
      }
    };
  });
};

/**
 * Salva uma batida no IndexedDB
 */
export const savePunch = async (punch: Punch): Promise<void> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['punches'], 'readwrite');
    const store = transaction.objectStore('punches');
    const request = store.add(punch);
    
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

/**
 * Obtém batidas não sincronizadas
 */
export const getUnsyncedPunches = async (): Promise<Punch[]> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['punches'], 'readonly');
    const store = transaction.objectStore('punches');
    const request = store.openCursor();
    const results: Punch[] = [];

    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        if (cursor.value.synced === false) {
          results.push(cursor.value);
        }
        cursor.continue();
      } else {
        resolve(results);
      }
    };
    request.onerror = () => reject(request.error);
  });
};

/**
 * Marca batidas como sincronizadas
 */
export const markPunchesSynced = async (ids: string[]): Promise<void> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['punches'], 'readwrite');
    const store = transaction.objectStore('punches');
    
    let completed = 0;
    ids.forEach(id => {
      const getRequest = store.get(id);
      getRequest.onsuccess = () => {
        const punch = getRequest.result;
        if (punch) {
          punch.synced = true;
          store.put(punch);
        }
        completed++;
        if (completed === ids.length) resolve();
      };
      getRequest.onerror = () => reject(getRequest.error);
    });
    
    if (ids.length === 0) resolve();
  });
};

/**
 * Salva funcionário no cache local
 */
export const cacheEmployee = async (employee: Employee): Promise<void> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['employees'], 'readwrite');
    const store = transaction.objectStore('employees');
    const request = store.put(employee);
    
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

/**
 * Busca funcionário por matrícula no cache
 */
export const getEmployeeByMatricula = async (matricula: string): Promise<Employee | null> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['employees'], 'readonly');
    const store = transaction.objectStore('employees');
    const index = store.index('matricula');
    const request = index.get(matricula);
    
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Busca funcionário por CPF no cache
 */
export const getEmployeeByCPF = async (cpf: string): Promise<Employee | null> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['employees'], 'readonly');
    const store = transaction.objectStore('employees');
    const index = store.index('cpf');
    const request = index.get(cpf.replace(/\D/g, ''));
    
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Obtém batidas do dia para um funcionário
 */
export const getTodayPunches = async (employeeId: string): Promise<Punch[]> => {
  const database = await initDB();
  const today = new Date().toISOString().split('T')[0];
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['punches'], 'readonly');
    const store = transaction.objectStore('punches');
    const index = store.index('employee_id');
    const request = index.getAll(employeeId);
    
    request.onsuccess = () => {
      const punches = request.result.filter((p: Punch) => 
        p.timestamp.startsWith(today)
      );
      resolve(punches.sort((a: Punch, b: Punch) => 
        a.timestamp.localeCompare(b.timestamp)
      ));
    };
    request.onerror = () => reject(request.error);
  });
};

/**
 * Obtém status de sincronização
 */
export const getSyncStatus = async (): Promise<SyncStatus> => {
  const unsynced = await getUnsyncedPunches();
  const lastSync = localStorage.getItem('lastSyncTime');
  
  return {
    pending: unsynced.length,
    lastSync: lastSync || undefined,
    isOnline: navigator.onLine
  };
};

/**
 * Salva configuração local
 */
export const saveConfig = async (key: string, value: unknown): Promise<void> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['config'], 'readwrite');
    const store = transaction.objectStore('config');
    const request = store.put({ key, value });
    
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
};

/**
 * Obtém configuração local
 */
export const getConfig = async <T>(key: string): Promise<T | null> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['config'], 'readonly');
    const store = transaction.objectStore('config');
    const request = store.get(key);
    
    request.onsuccess = () => resolve(request.result?.value || null);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Retorna todos os funcionários cacheados no IndexedDB
 */
export const getAllCachedEmployees = async (): Promise<Employee[]> => {
  const database = await initDB();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['employees'], 'readonly');
    const store = transaction.objectStore('employees');
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
};

/**
 * Retorna funcionários com biometria facial habilitada do cache local
 */
export const getCachedFacialEmployees = async (): Promise<Employee[]> => {
  const all = await getAllCachedEmployees();
  return all.filter(e => e.facial_enabled && e.ativo && e.foto_base64);
};

/**
 * Retorna todas as batidas de hoje do IndexedDB (todos os funcionários)
 */
export const getAllTodayPunches = async (): Promise<Punch[]> => {
  const database = await initDB();
  const today = new Date().toISOString().split('T')[0];
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['punches'], 'readonly');
    const store = transaction.objectStore('punches');
    const request = store.getAll();
    request.onsuccess = () => {
      const punches = (request.result || []).filter((p: Punch) =>
        p.timestamp.startsWith(today)
      );
      resolve(punches.sort((a: Punch, b: Punch) => a.timestamp.localeCompare(b.timestamp)));
    };
    request.onerror = () => reject(request.error);
  });
};

/**
 * Limpa dados antigos (mais de 90 dias)
 */
export const cleanupOldData = async (): Promise<number> => {
  const database = await initDB();
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 1825); // 5 years per CLT Art. 11
  const cutoff = cutoffDate.toISOString();
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['punches'], 'readwrite');
    const store = transaction.objectStore('punches');
    const index = store.index('timestamp');
    const range = IDBKeyRange.upperBound(cutoff);
    const request = index.openCursor(range);
    
    let deleted = 0;
    request.onsuccess = (event) => {
      const cursor = (event.target as IDBRequest).result;
      if (cursor) {
        if (cursor.value.synced) {
          cursor.delete();
          deleted++;
        }
        cursor.continue();
      } else {
        resolve(deleted);
      }
    };
    request.onerror = () => reject(request.error);
  });
};
