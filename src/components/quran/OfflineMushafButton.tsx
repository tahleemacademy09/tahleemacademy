import { useEffect, useSyncExternalStore } from "react";
import { Check, Download } from "lucide-react";

// Must match PrintedMushafPage.
const PAGE_CDN = "https://cdn.quran.ws/svg/pages/v1.1.1/hafs-kfqc";
const PAGE_CACHE = "tahleem-mushaf-pages-v2";
// Must match public/sw.js.
const ASSET_CACHE = "tahleem-assets-v1";
const TOTAL = 604;
const urlFor = (p: number) => `${PAGE_CDN}/${String(p).padStart(3, "0")}.svg`;

// Kept outside React so the download carries on when the menu is closed.
let state = { saved: 0, busy: false, failed: false };
const listeners = new Set<() => void>();
const set = (next: Partial<typeof state>) => { state = { ...state, ...next }; listeners.forEach(l => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

async function missingPages() {
  const cache = await caches.open(PAGE_CACHE);
  const have = new Set((await cache.keys()).map(r => r.url));
  return Array.from({ length: TOTAL }, (_, i) => i + 1).filter(p => !have.has(urlFor(p)));
}

/** Saves the app files already loaded, so the reader can open without internet. */
async function saveAppFiles() {
  const urls = new Set<string>([
    ...performance.getEntriesByType("resource").map(e => e.name),
    ...Array.from(document.querySelectorAll<HTMLScriptElement>("script[src]"), e => e.src),
    ...Array.from(document.querySelectorAll<HTMLLinkElement>("link[href]"), e => e.href),
  ]);
  const cache = await caches.open(ASSET_CACHE);
  await Promise.all([...urls]
    .filter(u => u.startsWith(`${location.origin}/assets/`) && /\.(js|css)$/.test(u))
    .map(u => cache.add(u).catch(() => {})));
}

async function downloadAll() {
  if (state.busy) return;
  set({ busy: true, failed: false });
  try {
    navigator.storage?.persist?.().catch(() => {});
    await saveAppFiles();
    const cache = await caches.open(PAGE_CACHE);
    const queue = await missingPages();
    set({ saved: TOTAL - queue.length });
    let failures = 0;
    const worker = async () => {
      // Stop early if the connection is clearly gone or storage is full.
      while (queue.length && failures < 12) {
        const url = urlFor(queue.shift()!);
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(String(res.status));
          await cache.put(url, res);
          set({ saved: state.saved + 1 });
        } catch { failures++; }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    set({ busy: false, failed: state.saved < TOTAL });
  } catch {
    set({ busy: false, failed: true });
  }
}

export default function OfflineMushafButton({ style }: { style?: React.CSSProperties }) {
  const { saved, busy, failed } = useSyncExternalStore(subscribe, () => state);

  useEffect(() => {
    if (!("caches" in window) || state.busy) return;
    missingPages().then(m => { if (!state.busy) set({ saved: TOTAL - m.length }); }).catch(() => {});
  }, []);

  if (!("caches" in window)) return null;
  const done = saved >= TOTAL;
  const label = done ? "Mushaf saved offline"
    : busy ? `Downloading ${saved}/${TOTAL}`
    : failed ? `Retry download (${saved}/${TOTAL})`
    : "Download full Mushaf";
  return (
    <button onClick={downloadAll} disabled={busy || done} style={{ ...style, display: "flex", alignItems: "center", gap: 8, borderRadius: 7 }}>
      {done ? <Check size={15} /> : <Download size={15} />} {label}
    </button>
  );
}
