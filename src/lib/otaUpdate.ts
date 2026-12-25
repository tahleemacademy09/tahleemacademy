import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import { isReloadSafe, onReloadSafe } from "@/lib/reloadGuard";
import { logDiag } from "@/lib/diagnostics";

const RAW_BASE = (import.meta.env.VITE_OTA_BASE_URL as string | undefined)?.trim();
const BASE = RAW_BASE ? (/^https?:\/\//i.test(RAW_BASE) ? RAW_BASE : `https://${RAW_BASE}`).replace(/\/$/, "") : undefined;
const BUILT_IN = (import.meta.env.VITE_OTA_VERSION as string | undefined) ?? "builtin";

interface Manifest { version: string; url: string; checksum?: string; size?: number; minNativeBuild?: number; notes?: string }
export interface OtaReady { bundleId: string; version: string; notes?: string }
/** Live download state, shown by the full-screen update gate while the bundle is coming down. */
export interface OtaProgress { version: string; percent: number; totalBytes?: number; notes?: string }

let ready: OtaReady | null = null;
let progress: OtaProgress | null = null;
let busy = false;
let lastCheck = 0;

/** A newer version exists but has NOT been downloaded yet — the user must tap "Update now" first. */
export interface OtaAvailable { version: string; notes?: string; totalBytes?: number }
let available: (OtaAvailable & { url: string; checksum?: string }) | null = null;
let downloading = false;
export const getOtaAvailable = (): OtaAvailable | null => available;
function setAvailable(a: typeof available) {
  available = a;
  window.dispatchEvent(new Event("ta:ota-available"));
}

export const getOtaReady = () => ready;
export const getOtaProgress = () => progress;
function setProgress(p: OtaProgress | null) {
  progress = p;
  window.dispatchEvent(new Event("ta:ota-progress"));
}

/** Bundle size in bytes: from the manifest, else ask the server (Content-Range of a 1-byte request). */
async function bundleSize(m: Manifest): Promise<number | undefined> {
  if (m.size && m.size > 0) return m.size;
  try {
    const r = await CapacitorHttp.get({ url: m.url, headers: { Range: "bytes=0-0" }, responseType: "blob", connectTimeout: 10000, readTimeout: 10000 });
    const h = r.headers || {};
    const cr = String(h["Content-Range"] ?? h["content-range"] ?? "");
    const total = parseInt(cr.split("/")[1] ?? "", 10);
    if (total > 0) return total;
    const cl = parseInt(String(h["Content-Length"] ?? h["content-length"] ?? ""), 10);
    if (r.status === 200 && cl > 1) return cl;
  } catch { /* size is optional — the bar still works from percent */ }
  return undefined;
}

/** Last thing the updater did, so "why didn't it update?" can be answered on the phone. */
const STATUS_KEY = "ta_ota_status";
function status(step: string, extra?: Record<string, unknown>) {
  logDiag(`ota:${step}`, extra);
  try { localStorage.setItem(STATUS_KEY, JSON.stringify({ step, at: new Date().toISOString(), base: BASE ?? null, ...extra })); } catch { /* ignore */ }
  try { window.dispatchEvent(new Event("ta:ota-status")); } catch { /* ignore */ }
}
export function getOtaStatus(): Record<string, unknown> | null {
  try { return JSON.parse(localStorage.getItem(STATUS_KEY) || "null"); } catch { return null; }
}

async function currentVersion(): Promise<string> {
  const { bundle } = await CapacitorUpdater.current();
  return bundle.version === "builtin" ? BUILT_IN : bundle.version;
}

/** Rejects if a native/web call never answers, so one stuck call can't freeze the updater forever. */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

// Native HTTP first (no CORS rules); if that fails or hangs, retry with the WebView's own fetch.
async function fetchManifest(): Promise<Manifest> {
  const url = `${BASE}/ota/manifest.json?t=${Date.now()}`;
  let m: any;
  try {
    const res = await withTimeout(CapacitorHttp.get({ url, headers: { "Cache-Control": "no-cache" }, responseType: "json", connectTimeout: 15000, readTimeout: 15000 }), 20000, "native manifest request");
    if (res.status !== 200) throw new Error(`manifest HTTP ${res.status}`);
    m = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
  } catch (nativeErr: any) {
    const r = await withTimeout(fetch(url, { cache: "no-store" }), 20000, "web manifest request").catch((we: any) => {
      throw new Error(`native: ${String(nativeErr?.message ?? nativeErr)} | web: ${String(we?.message ?? we)}`);
    });
    if (!r.ok) throw new Error(`manifest HTTP ${r.status} (native: ${String(nativeErr?.message ?? nativeErr)})`);
    m = await r.json();
  }
  if (!m?.version || !m?.url) throw new Error("manifest missing version/url");
  return m as Manifest;
}

/** Records WHY something failed (server probe + native log) so it can be read on the phone. */
async function recordFailure(e: any) {
  let probe = "";
  try {
    const m2 = await fetchManifest();
    const t0 = Date.now();
    const r = await CapacitorHttp.get({ url: m2.url, headers: { Range: "bytes=0-99" }, responseType: "blob", connectTimeout: 15000, readTimeout: 30000 });
    const h = r.headers || {};
    probe = ` | probe: HTTP ${r.status}, ${Date.now() - t0}ms, type=${h["Content-Type"] ?? h["content-type"]}, len=${h["Content-Length"] ?? h["content-length"]}, range=${h["Content-Range"] ?? h["content-range"]}, enc=${h["Content-Encoding"] ?? h["content-encoding"]}`;
  } catch (pe: any) {
    probe = ` | probe failed: ${String(pe?.message ?? pe)}`;
  }
  try {
    const AI = registerPlugin<any>("ApkInstaller");
    const lg = await AI.readLog();
    probe += " | NATIVE LOG: " + String(lg?.log ?? "").replace(/\n/g, " ¶ ");
  } catch (le: any) { probe += " | readLog failed: " + String(le?.message ?? le); }
  status("failed", { error: String(e?.message ?? e) + probe });
  console.warn("[OTA] failed", e);
}

export async function checkForOta(force = false): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (!BASE) { status("no-base-url"); return; }   // APK was built without the OTA_BASE_URL secret
  if (busy || downloading) return;
  if (!force && Date.now() - lastCheck < 60_000) return;
  lastCheck = Date.now();
  busy = true;
  try {
    status("checking");
    const m = await fetchManifest();
    status("reading-version", { server: m.version });
    const [cur, info] = await withTimeout(Promise.all([currentVersion(), App.getInfo()]), 15000, "reading installed version");
    if (m.version === cur) { status("up-to-date", { cur }); return; }
    // Versions look like 2026.12.20-1530 (UTC build time), so they sort by date. Never "update" to an
    // older bundle than the one this app already has (e.g. a fresh APK newer than the last OTA publish).
    const isStamp = (v: string) => /^\d{4}\.\d{2}\.\d{2}-\d{4}$/.test(v);
    if (isStamp(cur) && isStamp(m.version) && m.version < cur) { status("up-to-date", { cur, server: m.version, note: "server bundle is older than this app" }); return; }
    if (ready?.version === m.version || available?.version === m.version) return;
    if (m.minNativeBuild && parseInt(info.build, 10) < m.minNativeBuild) {
      status("needs-new-apk", { need: m.minNativeBuild, have: info.build });
      return;
    }

    // A copy we already downloaded earlier (app restarted before applying): just wait for the tap.
    let id: string | undefined;
    try {
      const { bundles } = await CapacitorUpdater.list();
      id = bundles.find((b) => b.version === m.version && b.status !== "error")?.id;
    } catch { /* fall through to "available" */ }
    if (id) {
      ready = { bundleId: id, version: m.version, notes: m.notes };
      status("ready", { version: m.version });
      window.dispatchEvent(new Event("ta:ota-ready"));
      return;
    }

    // New version: publish availability immediately so the startup gate can appear
    // before the app mounts. Fetching the optional size must not delay the gate.
    setAvailable({ version: m.version, notes: m.notes, url: m.url, checksum: m.checksum });
    status("available", { version: m.version });
    void bundleSize(m).then((totalBytes) => {
      if (totalBytes && available?.version === m.version) {
        setAvailable({ ...available, totalBytes });
        status("available", { version: m.version, totalBytes });
      }
    }).catch(() => { /* download size is optional */ });
  } catch (e: any) {
    // Show the failure immediately. The extra network/native diagnostics must
    // never leave the phone stuck displaying "checking".
    status("failed", { error: String(e?.message ?? e) });
    void recordFailure(e);
  } finally {
    busy = false;
  }
}

/** Called when the user taps "Update now" on the "Update available" screen. Throws if the download fails. */
export async function downloadOta(): Promise<void> {
  const a = available;
  if (!a || downloading) return;
  downloading = true;
  try {
    status("downloading", { version: a.version });
    let pct = -1; const evts: string[] = [];
    setProgress({ version: a.version, percent: 0, totalBytes: a.totalBytes, notes: a.notes });
    const lh = await (CapacitorUpdater as any).addListener("download", (ev: any) => {
      const p = Number(ev?.percent);
      if (Number.isFinite(p)) {
        pct = p;
        const clamped = Math.max(0, Math.min(100, p));
        if (!progress || clamped !== progress.percent) setProgress({ version: a.version, percent: clamped, totalBytes: a.totalBytes, notes: a.notes });
      }
    });
    const lf = await (CapacitorUpdater as any).addListener("downloadFailed", (ev: any) => { evts.push("downloadFailed " + JSON.stringify(ev)); });
    let id: string;
    try { id = (await CapacitorUpdater.download({ url: a.url, version: a.version, checksum: a.checksum })).id; }
    catch (de: any) { throw new Error(`${de?.message ?? de} | pct=${pct} | err=${JSON.stringify(de, Object.getOwnPropertyNames(de ?? {}))} | ${evts.join(";")}`); }
    finally { try { lh.remove(); lf.remove(); } catch {} }

    ready = { bundleId: id, version: a.version, notes: a.notes };
    status("ready", { version: a.version });
    window.dispatchEvent(new Event("ta:ota-ready"));
    setAvailable(null);
    setProgress(null);
  } catch (e: any) {
    setProgress(null); // back to the "Update available" screen, which shows a retry
    await recordFailure(e);
    throw e;
  } finally {
    downloading = false;
  }
}

export async function applyOta(): Promise<boolean> {
  if (!ready) return false;
  if (!isReloadSafe()) {
    const off = onReloadSafe(() => { off(); void applyOta(); });
    return false;
  }
  status("applying", { version: ready.version });
  await CapacitorUpdater.set({ id: ready.bundleId });
  return true;
}

/** Returns the first update check, so main.tsx can wait briefly for it before showing the app. Never rejects. */
export function initOta(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  // Must run first and fast: if this isn't called within ~10s of an update loading, the plugin rolls the update back.
  CapacitorUpdater.notifyAppReady().catch(() => {});
  const first = checkForOta(true);
  App.addListener("appStateChange", ({ isActive }) => { if (isActive) void checkForOta(); });
  return first;
}
