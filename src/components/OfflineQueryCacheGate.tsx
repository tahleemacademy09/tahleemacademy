import { useEffect, useState } from "react";
import { dehydrate, hydrate, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";

const DB_NAME = "tahleem-offline-query-cache";
const STORE = "snapshots";
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB unavailable"));
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "userId" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { dbPromise = null; reject(request.error); };
  });
  return dbPromise;
}

async function readSnapshot(userId: string): Promise<unknown | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(userId);
    request.onsuccess = () => resolve(request.result?.snapshot ?? null);
    request.onerror = () => reject(request.error);
  });
}

async function writeSnapshot(userId: string, snapshot: unknown): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ userId, savedAt: Date.now(), snapshot });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Offline cache write aborted"));
  });
}

/**
 * Restores successful React Query results before mounting routes, then keeps
 * the device cache updated. Each authenticated account has an isolated snapshot.
 * Pages that fetch directly with useEffect/local state need their own adapters.
 */
export default function OfflineQueryCacheGate({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { user, loading } = useAuth();
  const [readyForUser, setReadyForUser] = useState<string | null>(null);
  const [readyWithoutUser, setReadyWithoutUser] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user?.id) {
      setReadyWithoutUser(true);
      setReadyForUser(null);
      return;
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setReadyWithoutUser(false);
    setReadyForUser(null);

    void (async () => {
      try {
        const snapshot = await readSnapshot(user.id);
        if (active && snapshot) hydrate(queryClient, snapshot as Parameters<typeof hydrate>[1]);
      } catch (error) {
        console.warn("[OfflineCache] Could not restore saved app data:", error);
      }
      if (!active) return;

      const persist = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          const snapshot = dehydrate(queryClient, {
            shouldDehydrateQuery: query => query.state.status === "success",
          });
          void writeSnapshot(user.id, snapshot).catch(error => {
            console.warn("[OfflineCache] Could not save app data:", error);
          });
        }, 350);
      };

      const unsubscribe = queryClient.getQueryCache().subscribe(event => {
        if (event.type === "updated" && event.query.state.status === "success") persist();
      });
      (window as any).__tahleemOfflineCacheCleanup = unsubscribe;
      setReadyForUser(user.id);
    })();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      const cleanup = (window as any).__tahleemOfflineCacheCleanup;
      if (typeof cleanup === "function") cleanup();
      (window as any).__tahleemOfflineCacheCleanup = null;
    };
  }, [loading, user?.id, queryClient]);

  if (loading) return null;
  if (user?.id ? readyForUser !== user.id : !readyWithoutUser) return null;
  return <>{children}</>;
}
