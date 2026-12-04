/**
 * User-scoped IndexedDB storage for offline application data.
 *
 * Never store access tokens, passwords, payment credentials, or other secrets here.
 * Callers must include the authenticated user ID in every operation.
 */
const DB_NAME = "tahleem-academy-offline";
const DB_VERSION = 1;
const STORE_NAME = "records";

export interface OfflineRecord<T = unknown> {
  id: string;
  userId: string;
  scope: string;
  data: T;
  updatedAt: number;
  expiresAt: number | null;
}

let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Offline storage is unavailable in this browser."));
  }
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("userId", "userId", { unique: false });
        store.createIndex("scope", ["userId", "scope"], { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      databasePromise = null;
      reject(request.error ?? new Error("Could not open offline storage."));
    };
    request.onblocked = () => {
      databasePromise = null;
      reject(new Error("Offline storage upgrade is blocked by another open tab."));
    };
  });
  return databasePromise;
}

function recordId(userId: string, scope: string, key: string): string {
  return [userId, scope, key].map((part) => encodeURIComponent(part)).join("::");
}

export async function saveOffline<T>(
  userId: string,
  scope: string,
  key: string,
  data: T,
  ttlMs?: number,
): Promise<void> {
  if (!userId || !scope || !key) throw new Error("A user, scope, and key are required.");
  const db = await openDatabase();
  const now = Date.now();
  const record: OfflineRecord<T> = {
    id: recordId(userId, scope, key),
    userId,
    scope,
    data,
    updatedAt: now,
    expiresAt: ttlMs && ttlMs > 0 ? now + ttlMs : null,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save offline data."));
    tx.onabort = () => reject(tx.error ?? new Error("Offline save was cancelled."));
  });
}

export async function readOffline<T>(
  userId: string,
  scope: string,
  key: string,
): Promise<T | null> {
  if (!userId || !scope || !key) return null;
  const db = await openDatabase();
  const id = recordId(userId, scope, key);
  return new Promise<T | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => {
      const record = request.result as OfflineRecord<T> | undefined;
      if (!record || record.userId !== userId || record.expiresAt && record.expiresAt <= Date.now()) {
        if (record) void deleteOffline(userId, scope, key);
        resolve(null);
        return;
      }
      resolve(record.data);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not read offline data."));
  });
}

export async function deleteOffline(userId: string, scope: string, key: string): Promise<void> {
  if (!userId || !scope || !key) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(recordId(userId, scope, key));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not delete offline data."));
  });
}

export async function clearOfflineUser(userId: string): Promise<void> {
  if (!userId) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const request = store.index("userId").openKeyCursor(IDBKeyRange.only(userId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not clear offline data."));
  });
}
