// Persistent, user-scoped Al-Majlis cache. IndexedDB survives reloads and app restarts.
import type { ChatChannel, ChatMessage } from "@/components/majlis/types";

const DB_NAME = "tahleem-majlis-offline";
const DB_VERSION = 1;
const CHANNELS = "channels";
const MESSAGES = "messages";

type CacheRow<T> = { key: string; userId: string; savedAt: number; value: T };

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB unavailable"));
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CHANNELS)) db.createObjectStore(CHANNELS, { keyPath: "key" });
      if (!db.objectStoreNames.contains(MESSAGES)) db.createObjectStore(MESSAGES, { keyPath: "key" });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    request.onerror = () => { dbPromise = null; reject(request.error || new Error("Could not open offline cache")); };
  });
  return dbPromise;
}

async function read<T>(store: string, key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store, "readonly").objectStore(store).get(key);
    request.onsuccess = () => resolve((request.result?.value as T) ?? null);
    request.onerror = () => reject(request.error);
  });
}

async function write<T>(store: string, row: CacheRow<T>): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(row);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Offline cache write aborted"));
  });
}

export const loadMajlisChannels = (userId: string) =>
  read<ChatChannel[]>(CHANNELS, userId);

export const saveMajlisChannels = (userId: string, channels: ChatChannel[]) =>
  write(CHANNELS, { key: userId, userId, savedAt: Date.now(), value: channels });

export const loadMajlisMessages = (userId: string, channelId: string) =>
  read<ChatMessage[]>(MESSAGES, userId + ":" + channelId);

export const saveMajlisMessages = (userId: string, channelId: string, messages: ChatMessage[]) =>
  write(MESSAGES, { key: userId + ":" + channelId, userId, savedAt: Date.now(), value: messages });
