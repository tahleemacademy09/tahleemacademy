// Speech recognition for BOTH places the app runs:
//   • a normal browser (Chrome) → the browser's own Web Speech API;
//   • the Android / iOS app (Capacitor) → the phone's own recogniser through the native plugin
//     @capgo/capacitor-speech-recognition (the app's WebView has no Web Speech API).
// Both are handed out through ONE constructor shaped like the Web Speech API, so the screens that listen
// (Read & Reveal, the voice answers of the test) do not care which one they got.
import { Capacitor, registerPlugin } from "@capacitor/core";

/* ── the part of the Web Speech API the screens use ───────────────────────────────────────────────────── */
export interface SpeechAlt { transcript: string }
export interface SpeechResult { isFinal: boolean; length: number; [i: number]: SpeechAlt }
export interface SpeechEvent { results: { length: number; [i: number]: SpeechResult } }
export interface SpeechErrorEvent { error: string }
export interface SpeechInstance {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  /** `track`: listen to this microphone track instead of opening the microphone a second time (newer Chrome only;
   *  older browsers ignore it and open the microphone themselves). */
  start(track?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
}
export type SpeechCtor = new () => SpeechInstance;

/* ── native plugin (only a thin handle: the plugin itself is added to the Android build by `cap sync`) ─────── */
interface NativePlugin {
  start(o: { language?: string; maxResults?: number; partialResults?: boolean; popup?: boolean }): Promise<unknown>;
  stop(): Promise<void>;
  requestPermissions(): Promise<{ speechRecognition?: string }>;
  addListener(name: string, cb: (e: any) => void): Promise<{ remove(): Promise<void> }>;
}
const Native = registerPlugin<NativePlugin>("SpeechRecognition");

/* Android's recogniser is ONE shared engine: a start() that lands while the previous session is still being stopped is refused
 * ("recognizer busy") — the reciter then looked like it had died and had to be resumed by hand. Every start / stop therefore goes
 * through one queue, and a new session begins only after the previous stop has finished and the engine had a moment to settle. */
let chain: Promise<unknown> = Promise.resolve();
const queue = <T>(fn: () => Promise<T>): Promise<T> => { const p = chain.then(fn, fn); chain = p.catch(() => undefined); return p; };
const settle = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Android emits this only after SpeechRecognizer has released its native resources.
// Use it as the primary restart gate; older plugin builds fall back to a short settle.
let readySequence = 0;
let pendingReadyAfter: number | null = null;
let readyListenerPromise: Promise<unknown> | null = null;
const readyWaiters = new Set<() => void>();

function ensureReadyListener(): Promise<unknown> {
  if (!readyListenerPromise) {
    readyListenerPromise = Native.addListener("readyForNextSession", () => {
      readySequence += 1;
      for (const resolve of [...readyWaiters]) resolve();
    }).catch(() => null);
  }
  return readyListenerPromise;
}

function waitForReadyAfter(sequence: number, timeoutMs = 1200): Promise<boolean> {
  if (readySequence > sequence) return Promise.resolve(true);
  return new Promise((resolve) => {
    let finished = false;
    const finish = (ready: boolean) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      readyWaiters.delete(onReady);
      resolve(ready);
    };
    const onReady = () => {
      if (readySequence > sequence) finish(true);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    readyWaiters.add(onReady);
    if (readySequence > sequence) finish(true);
  });
}

let permissionOk = false;   // asked once per app run — asking again on every restart only adds delay

/** true inside the installed app when this build contains the native speech plugin */
export const nativeSpeechAvailable = (): boolean => {
  try { return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("SpeechRecognition"); } catch { return false; }
};

/** The plugin reports Android recogniser errors as codes / words; the screens understand the Web Speech names. */
function mapError(code: string, message = ""): string {
  const c = `${code} ${message}`.toLowerCase();
  if (/permission|insufficient|not.?allowed|denied/.test(c)) return "not-allowed";
  if (/network|timeout.*network|server/.test(c)) return "network";
  if (/busy|audio|microphone|recorder/.test(c)) return "audio-capture";   // another recorder holds the microphone
  if (/no.?match|no.?speech|speech.?timeout|silence/.test(c)) return "no-speech";
  return "aborted";
}

class NativeSpeech implements SpeechInstance {
  lang = "ar-SA"; continuous = true; interimResults = true; maxAlternatives = 3;
  onresult: ((e: SpeechEvent) => void) | null = null;
  onerror: ((e: SpeechErrorEvent) => void) | null = null;
  onend: (() => void) | null = null;

  private handles: Array<{ remove(): Promise<void> }> = [];
  private alive = false;          // between start() and the session ending
  private last: string[] = [];    // the latest transcript(s) of this session
  private finalSent = false;
  private readySequenceAtStart = 0;

  private emit(final: boolean) {
    if (!this.last.length) return;
    const alts = this.last.slice(0, Math.max(1, this.maxAlternatives));
    const res: SpeechResult = { isFinal: final, length: alts.length };
    alts.forEach((t, i) => { res[i] = { transcript: t }; });
    this.onresult?.({ results: { length: 1, 0: res } });
    if (final) this.finalSent = true;
  }
  private async cleanup() {
    const hs = this.handles; this.handles = [];
    await Promise.allSettled(hs.map(async (h) => { await h.remove(); }));
  }
  private end() {
    if (!this.alive) return;
    this.alive = false;
    // If the ready event arrived before the stopped event, the recognizer is
    // already free. Otherwise, the next instance must wait for that event.
    pendingReadyAfter = readySequence > this.readySequenceAtStart
      ? null
      : this.readySequenceAtStart;
    if (!this.finalSent) this.emit(true);   // what was heard when the session closed counts as final
    // Do not let the next Android recogniser session attach listeners while the old session's
    // listeners are still being removed. The microphone capture/recorder belongs to the page
    // and remains active while this short-lived platform recogniser session is recycled.
    void this.cleanup().finally(() => this.onend?.());
  }

  start() {
    if (this.alive) return;
    this.alive = true; this.last = []; this.finalSent = false;
    void queue(async () => {
      if (!this.alive) return;                       // aborted while waiting for its turn
      try {
        await ensureReadyListener();
        if (!this.alive) return;
        if (pendingReadyAfter !== null) {
          const waitingFor = pendingReadyAfter;
          const ready = await waitForReadyAfter(waitingFor);
          if (!ready) await settle(250); // compatibility fallback for older native plugin builds
          if (pendingReadyAfter === waitingFor) pendingReadyAfter = null;
        }
        if (!this.alive) return;
        this.readySequenceAtStart = readySequence;
        if (!permissionOk) {
          const perm = await Native.requestPermissions().catch(() => null);
          if (perm && perm.speechRecognition === "denied") { this.fail("not-allowed"); return; }
          permissionOk = true;
        }
        if (!this.alive) return;
        this.handles.push(await Native.addListener("partialResults", (e: { matches?: string[] }) => {
          if (!this.alive) return;
          const m = (e?.matches ?? []).filter((x) => typeof x === "string" && x.trim());
          if (!m.length) return;
          this.last = m; this.emit(false);
        }));
        this.handles.push(await Native.addListener("listeningState", (e: { state?: string; status?: string }) => {
          if ((e?.state ?? e?.status) === "stopped") this.end();
        }));
        this.handles.push(await Native.addListener("error", (e: { code?: string; message?: string }) => {
          if (!this.alive) return;
          const mapped = mapError(String(e?.code ?? ""), String(e?.message ?? ""));
          if (mapped !== "no-speech" && mapped !== "aborted") this.onerror?.({ error: mapped });
          else if (mapped === "no-speech") this.onerror?.({ error: "no-speech" });
          // the session is over either way: 'listeningState: stopped' normally follows, but do not rely on it
          setTimeout(() => this.end(), 150);
        }));
        if (!this.alive) { void this.cleanup(); return; }
        // not awaited: with some plugin versions this promise only settles when the session ends, and a stop() queued behind it would never run
        Native.start({ language: this.lang, maxResults: this.maxAlternatives, partialResults: true, popup: false })
          .catch((err) => this.fail(mapError("", String((err as { message?: string })?.message ?? err))));
      } catch (err) {
        const msg = String((err as { message?: string })?.message ?? err);
        this.fail(mapError("", msg));
      }
    });
  }
  private fail(code: string) {
    if (!this.alive) return;
    this.onerror?.({ error: code });
    this.end();
  }
  stop() { void queue(async () => { await Native.stop().catch(() => { /* ended already */ }); }); setTimeout(() => this.end(), 1200); }
  abort() {
    // the screens clear their handlers before aborting, so nothing is reported
    this.onresult = null; this.onerror = null; this.onend = null;
    this.alive = false;
    pendingReadyAfter = this.readySequenceAtStart;
    void this.cleanup();
    void queue(async () => {
      await ensureReadyListener();
      await Native.stop().catch(() => { /* noop */ });
      const ready = await waitForReadyAfter(this.readySequenceAtStart);
      if (!ready) await settle(250); // bounded fallback; do not block future sessions indefinitely
      if (pendingReadyAfter === this.readySequenceAtStart) pendingReadyAfter = null;
    });
  }
}

/** The speech recogniser to use here (app → native plugin, browser → Web Speech API), or null when there is none. */
export function getSpeechCtor(): SpeechCtor | null {
  if (nativeSpeechAvailable()) return NativeSpeech as unknown as SpeechCtor;
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}
