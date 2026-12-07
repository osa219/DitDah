import type { IStorageAdapter, IShellAdapter, RuntimeTarget } from './adapter';

const DB_NAME = 'ditdah-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const LOCAL_STORAGE_PREFIX = 'ditdah:';
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface StorageExportPayload {
  app: 'ditdah';
  version: 1;
  exportedAt: string;
  entries: Record<string, unknown>;
}

interface KvStoreBackend {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  entries(): Promise<Record<string, unknown>>;
}

function hasIndexedDb(): boolean {
  return typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
}

function hasLocalStorage(): boolean {
  try {
    return typeof globalThis.localStorage !== 'undefined' && globalThis.localStorage !== null;
  } catch {
    return false;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function createIndexedDbBackend(): KvStoreBackend {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const getDb = () => {
    if (!dbPromise) {
      dbPromise = openDatabase();
    }
    return dbPromise;
  };

  return {
    async get<T>(key: string): Promise<T | null> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error(`IndexedDB get failed for key "${key}"`));
      });
    },
    async set<T>(key: string, value: T): Promise<void> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error(`IndexedDB set failed for key "${key}"`));
      });
    },
    async remove(key: string): Promise<void> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error ?? new Error(`IndexedDB delete failed for key "${key}"`));
      });
    },
    async entries(): Promise<Record<string, unknown>> {
      const db = await getDb();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            const key = String(cursor.key);
            if (!FORBIDDEN_KEYS.has(key)) {
              result[key] = cursor.value;
            }
            cursor.continue();
          } else {
            resolve({ ...result });
          }
        };
        cursorReq.onerror = () => reject(cursorReq.error ?? new Error('IndexedDB cursor failed'));
      });
    },
  };
}

function createLocalStorageBackend(): KvStoreBackend {
  return {
    async get<T>(key: string): Promise<T | null> {
      const raw = globalThis.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${key}`);
      if (raw === null) return null;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return null;
      }
    },
    async set<T>(key: string, value: T): Promise<void> {
      globalThis.localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${key}`, JSON.stringify(value));
    },
    async remove(key: string): Promise<void> {
      globalThis.localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}${key}`);
    },
    async entries(): Promise<Record<string, unknown>> {
      const result: Record<string, unknown> = {};
      for (let i = 0; i < globalThis.localStorage.length; i += 1) {
        const fullKey = globalThis.localStorage.key(i);
        if (!fullKey || !fullKey.startsWith(LOCAL_STORAGE_PREFIX)) continue;
        const shortKey = fullKey.slice(LOCAL_STORAGE_PREFIX.length);
        if (FORBIDDEN_KEYS.has(shortKey)) continue;
        const raw = globalThis.localStorage.getItem(fullKey);
        if (raw !== null) {
          try {
            result[shortKey] = JSON.parse(raw);
          } catch {
            result[shortKey] = raw;
          }
        }
      }
      return result;
    },
  };
}

function createMemoryBackend(): KvStoreBackend {
  const store = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | null> {
      return store.has(key) ? (store.get(key) as T) : null;
    },
    async set<T>(key: string, value: T): Promise<void> {
      store.set(key, value);
    },
    async remove(key: string): Promise<void> {
      store.delete(key);
    },
    async entries(): Promise<Record<string, unknown>> {
      const result: Record<string, unknown> = {};
      for (const [k, v] of store.entries()) {
        if (!FORBIDDEN_KEYS.has(k)) {
          result[k] = v;
        }
      }
      return result;
    },
  };
}

export function validateStorageImportPayload(json: string): StorageExportPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new Error(`Invalid JSON backup payload: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Invalid backup payload: root must be an object');
  }

  const record = parsed as Record<string, unknown>;
  if (record.app !== 'ditdah') {
    throw new Error('Invalid backup payload: unrecognized application identifier');
  }
  if (record.version !== 1) {
    throw new Error(`Unsupported backup payload version: ${String(record.version)}`);
  }
  if (typeof record.entries !== 'object' || record.entries === null || Array.isArray(record.entries)) {
    throw new Error('Invalid backup payload: entries must be a key-value map');
  }

  return {
    app: 'ditdah',
    version: 1,
    exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : new Date().toISOString(),
    entries: record.entries as Record<string, unknown>,
  };
}

export function createWebStorageAdapter(): IStorageAdapter {
  const memoryFallback = createMemoryBackend();
  const primary: KvStoreBackend = hasIndexedDb()
    ? createIndexedDbBackend()
    : hasLocalStorage()
      ? createLocalStorageBackend()
      : memoryFallback;

  const fallback: KvStoreBackend = hasLocalStorage() ? createLocalStorageBackend() : memoryFallback;

  const withFallback = async <R>(op: (backend: KvStoreBackend) => Promise<R>): Promise<R> => {
    try {
      return await op(primary);
    } catch {
      return op(fallback);
    }
  };

  return {
    get<T>(key: string): Promise<T | null> {
      return withFallback((b) => b.get<T>(key));
    },
    set<T>(key: string, value: T): Promise<void> {
      return withFallback((b) => b.set<T>(key, value));
    },
    remove(key: string): Promise<void> {
      return withFallback((b) => b.remove(key));
    },
    async exportAllJson(): Promise<string> {
      const entries = await withFallback((b) => b.entries());
      const payload: StorageExportPayload = {
        app: 'ditdah',
        version: 1,
        exportedAt: new Date().toISOString(),
        entries,
      };
      return JSON.stringify(payload, null, 2);
    },
    async importAllJson(json: string): Promise<void> {
      const payload = validateStorageImportPayload(json);
      for (const [key, value] of Object.entries(payload.entries)) {
        if (!key || FORBIDDEN_KEYS.has(key)) continue;
        await withFallback((b) => b.set(key, value));
      }
    },
  };
}

export function downloadBrowserBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createWebShellAdapter(): IShellAdapter {
  const target: RuntimeTarget = 'web';

  const supportsFullscreen =
    typeof document !== 'undefined' &&
    typeof document.documentElement?.requestFullscreen === 'function';

  return {
    target,
    supportsWindowControls: false,
    supportsFullscreen,
    async minimize(): Promise<void> {
      // Browser tabs do not expose native window minimization.
    },
    async toggleMaximize(): Promise<void> {
      // Browser tabs do not expose native window maximization.
    },
    async close(): Promise<void> {
      // Browser tabs do not expose native window close from app chrome.
    },
    isFullscreen(): boolean {
      if (typeof document === 'undefined') return false;
      return Boolean(document.fullscreenElement);
    },
    async toggleFullscreen(): Promise<boolean> {
      if (typeof document === 'undefined') return false;
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
          return false;
        }
        if (document.documentElement?.requestFullscreen) {
          await document.documentElement.requestFullscreen();
          return Boolean(document.fullscreenElement);
        }
      } catch {
        return Boolean(document.fullscreenElement);
      }
      return false;
    },
    async downloadBlob(blob: Blob, filename: string): Promise<void> {
      downloadBrowserBlob(blob, filename);
    },
  };
}

export function createWebAdapter() {
  return {
    target: 'web' as const,
    storage: createWebStorageAdapter(),
    shell: createWebShellAdapter(),
  };
}
