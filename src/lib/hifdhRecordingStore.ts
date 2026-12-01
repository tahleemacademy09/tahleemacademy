const IDB_NAME  = "tahleem_hifdh_audio";
const IDB_STORE = "partial_blobs";

function _openAudioIDB(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = e =>
      (e.target as IDBOpenDBRequest).result.createObjectStore(IDB_STORE);
    req.onsuccess = e => res((e.target as IDBOpenDBRequest).result);
    req.onerror   = () => rej(req.error);
  });
}
export async function idbSaveBlob(key: string, blob: Blob): Promise<void> {
  try {
    const db = await _openAudioIDB();
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(blob, key);
      tx.oncomplete = () => { db.close(); res(); };
      tx.onerror    = () => { db.close(); rej(tx.error); };
    });
  } catch { /* non-critical */ }
}
export async function idbLoadBlob(key: string): Promise<Blob | null> {
  try {
    const db = await _openAudioIDB();
    return await new Promise<Blob | null>((res, rej) => {
      const tx  = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => { db.close(); res(req.result ?? null); };
      req.onerror   = () => { db.close(); rej(req.error); };
    });
  } catch { return null; }
}
export async function idbDeleteBlob(key: string): Promise<void> {
  try {
    const db = await _openAudioIDB();
    await new Promise<void>(res => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => { db.close(); res(); };
      tx.onerror    = () => { db.close(); res(); };
    });
  } catch { /* non-critical */ }
}

// ── A recording that is paused / interrupted is kept on the device so the student can carry on later ──
// meta (localStorage): { secs, segs, paused, page, savedAt }.  Audio (IndexedDB): earlier pieces `_seg_<i>` + the
// piece being recorded `_partial`.  Each piece is a complete MediaRecorder file; they are joined when the student finishes.
export const recMetaKey = (u: string, d: string) => `hifdh_rec_${u}_${d}`;
export const recSegKey  = (u: string, d: string, i: number) => `${u}_${d}_seg_${i}`;
export async function clearSavedRecording(u: string, d: string): Promise<void> {
  let n = 0;
  try {
    const m = JSON.parse(localStorage.getItem(recMetaKey(u, d)) || "null");
    n = Number(m?.segs) || 0;
    localStorage.removeItem(recMetaKey(u, d));
  } catch { /* noop */ }
  for (let i = 0; i < n + 2; i++) await idbDeleteBlob(recSegKey(u, d, i));
  await idbDeleteBlob(`${u}_${d}_partial`);
}