/**
 * IndexedDB Offline Storage Service for Rider PWA
 * Provides offline-capable data persistence for rider panel
 */

const DB_NAME = 'crosscart-rider';
const DB_VERSION = 1;

interface StoreConfig {
  name: string;
  keyPath: string;
  autoIncrement?: boolean;
  indexes?: { name: string; keyPath: string; options?: IDBIndexParameters }[];
}

const STORES: StoreConfig[] = [
  { name: 'pending-actions', keyPath: 'id', autoIncrement: true },
  { name: 'pending-cod', keyPath: 'id', autoIncrement: true },
  { name: 'pending-locations', keyPath: 'id', autoIncrement: true },
  { name: 'parcels-offline', keyPath: 'awb' },
  { name: 'rider-profile', keyPath: 'id' },
  { name: 'delivery-queue', keyPath: 'id', autoIncrement: true },
  { name: 'sync-log', keyPath: 'id', autoIncrement: true },
];

export class IndexedDBService {
  private db: IDBDatabase | null = null;

  async open(): Promise<IDBDatabase> {
    if (this.db) return this.db;

    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        STORES.forEach((store) => {
          if (!db.objectStoreNames.contains(store.name)) {
            const objectStore = db.createObjectStore(store.name, {
              keyPath: store.keyPath,
              autoIncrement: store.autoIncrement || false,
            });
            store.indexes?.forEach((index) => {
              objectStore.createIndex(index.name, index.keyPath, index.options);
            });
          }
        });
      };

      request.onsuccess = (event) => {
        this.db = (event.target as IDBOpenDBRequest).result;
        resolve(this.db);
      };

      request.onerror = () => reject(request.error);
    });
  }

  async add<T>(storeName: string, data: T): Promise<number> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.add(data);
      request.onsuccess = () => resolve(request.result as unknown as number);
      request.onerror = () => reject(request.error);
    });
  }

  async get<T>(storeName: string, key: string | number): Promise<T | undefined> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error);
    });
  }

  async getAll<T>(storeName: string): Promise<T[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.getAll();
      request.onsuccess = () => resolve((request.result as T[]) || []);
      request.onerror = () => reject(request.error);
    });
  }

  async put<T>(storeName: string, data: T): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.put(data);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async delete(storeName: string, key: string | number): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async clear(storeName: string): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async getByIndex<T>(storeName: string, indexName: string, value: any): Promise<T[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const index = store.index(indexName);
      const request = index.getAll(value);
      request.onsuccess = () => resolve((request.result as T[]) || []);
      request.onerror = () => reject(request.error);
    });
  }

  async count(storeName: string): Promise<number> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  /**
   * Queue an action for background sync when online.
   */
  async queueAction(type: string, data: any, token: string): Promise<void> {
    const id = Date.now() + Math.random().toString(36).substr(2, 4);
    await this.add('pending-actions', {
      id,
      type,
      data,
      token,
      createdAt: new Date().toISOString(),
      synced: false,
    });

    // Register background sync
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      const registration = await navigator.serviceWorker.ready;
      await (registration as any).sync.register('sync-deliveries');
    }
  }

  /**
   * Queue a COD deposit for offline sync.
   */
  async queueCODDeposit(deposit: any, token: string): Promise<void> {
    await this.add('pending-cod', { id: Date.now(), deposit, token, createdAt: new Date() });
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      const registration = await navigator.serviceWorker.ready;
      await (registration as any).sync.register('sync-cod-deposits');
    }
  }

  /**
   * Queue a GPS location update for offline sync.
   */
  async queueLocation(latitude: number, longitude: number, token: string): Promise<void> {
    await this.add('pending-locations', { id: Date.now(), latitude, longitude, token, createdAt: new Date().toISOString() });
    if ('serviceWorker' in navigator && 'SyncManager' in window) {
      const registration = await navigator.serviceWorker.ready;
      await (registration as any).sync.register('sync-locations');
    }
  }

  /**
   * Cache parcel data for offline access.
   */
  async cacheParcel(parcel: any): Promise<void> {
    await this.put('parcels-offline', parcel);
  }

  /**
   * Get cached parcel data.
   */
  async getCachedParcel(awb: string): Promise<any> {
    return this.get('parcels-offline', awb);
  }

  /**
   * Save rider profile offline.
   */
  async saveRiderProfile(profile: any): Promise<void> {
    await this.put('rider-profile', profile);
  }

  /**
   * Get offline status summary.
   */
  async getOfflineStatus(): Promise<{
    pendingActions: number;
    pendingCOD: number;
    pendingLocations: number;
    cachedParcels: number;
  }> {
    const [pendingActions, pendingCOD, pendingLocations, cachedParcels] = await Promise.all([
      this.count('pending-actions'),
      this.count('pending-cod'),
      this.count('pending-locations'),
      this.count('parcels-offline'),
    ]);
    return { pendingActions, pendingCOD, pendingLocations, cachedParcels };
  }
}

// Singleton instance
export const dbService = new IndexedDBService();
