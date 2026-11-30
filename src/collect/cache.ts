export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, unknown>();
  async get<T>(key: string) { return this.map.get(key) as T | undefined; }
  async set(key: string, value: unknown) { this.map.set(key, structuredClone(value)); }
  async delete(key: string) { this.map.delete(key); }
  async keys() { return [...this.map.keys()]; }
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

// The database keeps its first name (from Intune RSOP), so existing caches stay valid.
export function openIdbStore(dbName = 'intune-rsop', storeName = 'cache'): KeyValueStore {
  const db = new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(storeName);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const store = async (mode: IDBTransactionMode) => (await db).transaction(storeName, mode).objectStore(storeName);
  return {
    async get<T>(key: string) { return (await req((await store('readonly')).get(key))) as T | undefined; },
    async set(key: string, value: unknown) { await req((await store('readwrite')).put(value, key)); },
    async delete(key: string) { await req((await store('readwrite')).delete(key)); },
    async keys() { return (await req((await store('readonly')).getAllKeys())).map(String); },
  };
}

interface Entry<T> { savedAt: number; version?: string; value: T }

export class TenantCache {
  constructor(private readonly kv: KeyValueStore, private readonly tenantId: string, private readonly now: () => number = () => Date.now()) {}
  private key(name: string) { return `${this.tenantId}:${name}`; }

  async getFresh<T>(name: string, maxAgeMs: number): Promise<T | undefined> {
    const e = await this.kv.get<Entry<T>>(this.key(name));
    return e && this.now() - e.savedAt <= maxAgeMs ? e.value : undefined;
  }
  async getVersioned<T>(name: string, version: string): Promise<T | undefined> {
    const e = await this.kv.get<Entry<T>>(this.key(name));
    return e && e.version === version ? e.value : undefined;
  }
  async put(name: string, value: unknown, version?: string): Promise<void> {
    await this.kv.set(this.key(name), { savedAt: this.now(), version, value });
  }
  /** The cached value while `version` matches; otherwise fetches and stores it. Without a version nothing is cached. */
  async versioned<T>(name: string, version: string | undefined, fetch: () => Promise<T>): Promise<T> {
    if (version) {
      const hit = await this.getVersioned<T>(name, version);
      if (hit !== undefined) return hit;
    }
    const value = await fetch();
    if (version) await this.put(name, value, version);
    return value;
  }
  async clear(): Promise<void> {
    const prefix = `${this.tenantId}:`;
    for (const k of await this.kv.keys()) if (k.startsWith(prefix)) await this.kv.delete(k);
  }
}
