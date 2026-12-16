// src/components/hifdh/DailyReadReveal.tsx
// The recitation screen of the Daily Hifdh Revision: "Read & Reveal".
//
// It replaces everything from the moment the student taps Start Reciting. The page's own interface (header, timer,
// Pause / Finished buttons, result screen, grades, review grid, 75 % gate, quiz …) is unchanged — this component only
// draws the recitation screen and grades the words with the browser's live Arabic speech recognition.
//
//  • The verses to recite are exactly the ones the admin assigned for today (the page passes them in already clipped);
//    the printed Madinah Mushaf page(s) are shown with ONLY those verses covered and uncovered word by word.
//  • Strict mode (as in the admin test): a skipped / wrong word buzzes, says "خطأ" and waits until it is corrected.
//  • The microphone NEVER stops because of a mistake: a verse restart only rewinds the words on screen (the recogniser keeps
//    running), and every recogniser hiccup (busy engine, dropped network, silence timeout) heals itself — the reciter is
//    only paused for a real, permanent failure (permission refused).
//  • Between two surahs on one page the Bismillah may be read — it is never a mistake (see revealEngine).
//  • The page's own recorder keeps recording the audio on the same microphone. Some phones will not let speech
//    recognition and a recorder share the microphone, so this component watches both and tells the page (see
//    onMicConflict / onAudioSilent) — the recitation is never lost either way.
//  • At Finish it hands the page a grade for every printed word (same order as refTokens of the assigned ayahs), so the
//    page's result screen, saved results and staff review work exactly as before.
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { AlertCircle, Loader2, MicOff, Pause, Play, RotateCcw } from "lucide-react";
import { getGlyphPage, loadGlyphFont, type GlyphLine } from "@/components/quran/mushafGlyphs";
import { buildQcfPlanRanges, rangesOf, type QcfPlan } from "@/lib/qcfPlan";
import {
  buildWords, cloneState, feed, initialState, skipWord, stateScore, stripCumulative, summarize, tokenize,
  type RevealState, type RevealStatus, type RevealWord,
} from "@/lib/revealEngine";
import { refTokens, type WordResult } from "@/lib/recitationCompare";
import { gradeAgainstAyahs, type RevealAyah } from "@/lib/revealGrading";
import { getSpeechCtor, type SpeechAlt, type SpeechResult, type SpeechEvent, type SpeechInstance, type SpeechCtor } from "@/lib/nativeSpeech";
import QcfMushafReveal from "./QcfMushafReveal";
import { TextReader } from "./RecitationReveal";

const G1 = "#0f2d1f", G2 = "#1a3d27", G3 = "#276749";
const GOLD = "#c9a84c", BRD = "#e5ddd3", W = "#ffffff", PASS = "#16a34a", FAIL = "#dc2626";
const ARABIC = "'Amiri Quran','Amiri','Noto Naskh Arabic',serif";

/* ── speech recognition: the browser's (Chrome) or the app's native one, behind one Web-Speech-shaped constructor ── */
type SRAlt = SpeechAlt;
type SRResult = SpeechResult;
type SREvent = SpeechEvent;
type SRInstance = SpeechInstance;
type SRCtor = SpeechCtor;
const getSR = (): SRCtor | null => getSpeechCtor();
/** Can this browser / app run Read & Reveal? */
export const readRevealSupported = (): boolean => {
  try { if (localStorage.getItem("hifdh_reveal") === "0") return false; } catch { /* noop */ }
  return getSR() !== null;
};

/* ── "خطأ": your own recording (public/sounds/khata.mp3) or the device's Arabic voice ───────────────────── */
let khata: HTMLAudioElement | null = null;
let khataBad = false;
let arVoice: SpeechSynthesisVoice | null = null;
/** Call on a user tap: preloads the sound and the Arabic voice so "خطأ" plays with no delay later. */
export function warmKhata() {
  try {
    if (!khata && !khataBad) {
      khata = new Audio("/sounds/khata.mp3");
      khata.preload = "auto"; khata.onerror = () => { khataBad = true; }; khata.load();
    }
    arVoice = window.speechSynthesis?.getVoices().find((v) => v.lang.toLowerCase().startsWith("ar")) ?? arVoice;
  } catch { /* noop */ }
}
async function speakTts() {
  // Android WebView does not consistently expose SpeechSynthesis voices. Use Android's
  // native TextToSpeech engine in the installed app, with the same Arabic phrase/settings.
  if (Capacitor.isNativePlatform()) {
    try {
      const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
      await TextToSpeech.speak({ text: "خطأ", lang: "ar-SA", rate: 0.95, pitch: 1, volume: 1 });
      return;
    } catch (e) {
      console.warn("[hifdh] native Arabic TTS unavailable; trying web/audio fallback", e);
    }
  }
  try {
    const sy = window.speechSynthesis;
    if (!sy) return;
    if (sy.speaking) sy.cancel();
    const u = new SpeechSynthesisUtterance("خطأ");
    u.lang = "ar-SA"; u.rate = 1; u.volume = 1;
    if (arVoice) u.voice = arVoice;
    sy.speak(u);
  } catch { /* noop */ }
}
function speakKhata() {
  if (Capacitor.isNativePlatform()) { void speakTts(); return; }
  if (khata && !khataBad) { try { khata.currentTime = 0; khata.play().catch(() => { void speakTts(); }); return; } catch { /* fall through */ } }
  void speakTts();
}

/* ── public types ────────────────────────────────────────────────────────────────────────────────────────── */

export interface RevealFinish {
  /** one grade per printed word, same order and count as refTokens(ayahs.map(a => a.text).join(" ")) */
  words: WordResult[];
  /** what the recogniser heard for each of those words ("" = nothing) */
  heard: string[];
  /** everything the recogniser wrote (final results), joined */
  heardText: string;
  /** how many words were reached at all */
  checked: number;
  mistakes: number;
}
export interface RevealHandle {
  /** stop listening and return the grading — null when nothing has been recited yet */
  finish(): RevealFinish | null;
}

export type { RevealAyah };

/* ── one mistake per verse: a second mistake in the same verse sends the reciter back to that verse's first word ── */
const sameVerse = (a: RevealWord, b: RevealWord) => a.ayah === b.ayah && a.surah === b.surah;
function verseRange(w: RevealWord[], i: number): [number, number] {
  let a = i, b = i + 1;
  while (a > 0 && sameVerse(w[a - 1], w[i])) a--;
  while (b < w.length && sameVerse(w[b], w[i])) b++;
  return [a, b];
}
/** mistakes recorded in words [a,b): corrected words, skipped words, and the word being blocked on right now */
function mistakesIn(s: RevealState, a: number, b: number): number {
  let n = 0;
  for (let i = a; i < b; i++) if (s.fixed[i] || s.status[i] === "missed") n++;
  if (s.blocked && s.cursor >= a && s.cursor < b) n++;
  return n;
}
/** a second mistake in one verse sends the reader back to that verse's first word (switch off: localStorage hifdh_verse_restart = "0") */
const verseRestartOn = (): boolean => { try { return localStorage.getItem("hifdh_verse_restart") !== "0"; } catch { return true; } };
/** wipe the verse [a,b) back to "not recited yet" and drop its mistakes from the count (mutates `s`) */
function resetVerse(s: RevealState, a: number, b: number) {
  const removed = mistakesIn(s, a, b);
  for (let i = a; i < b; i++) { s.status[i] = "pending"; s.heard[i] = null; s.fixed[i] = false; }
  if (s.cursor >= a) { s.cursor = a; s.blocked = false; s.junk = []; s.pre = 0; s.preAt = a; }   // the Bismillah before this verse may be read again
  s.errors = Math.max(0, s.errors - removed);
}

const fmt = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

export default function DailyReadReveal({
  ayahs, pageNumbers, title, subtitle, dots, backButton, recSecs, paused, onPause, onResume, onFinish, onRetry, handleRef,
  getMicLevel, onMicConflict, onAudioSilent, audioOn, getAudioTrack, textOnly = false, showContext = false, contextVerses, hideOutside,
}: {
  ayahs: RevealAyah[];
  /** the Mushaf page(s) of today's assignment (the admin's setting — the page decides them) */
  pageNumbers: number[];
  /** Use the same progressive word reveal in compact test prompts that do not have a printed Mushaf page. */
  textOnly?: boolean;
  /** Show the whole printed page as readable context while the requested passage reveals progressively. */
  showContext?: boolean;
  hideOutside?: boolean;
/** With showContext: the only verse(s) outside the passage that stay visible (the cue the reciter recited). */
  contextVerses?: { surah: number; ayah: number }[];
  title: string; subtitle: string;
  dots?: { total: number; idx: number } | null;
  backButton: ReactNode;
  recSecs: number;
  paused: boolean;
  onPause: () => void; onResume: () => void;
  /** the Finished button (and the automatic finish once every word has been recited) — the page then calls handleRef.current.finish() */
  onFinish: () => void;
  /** the retry icon: throw this attempt away and start the page again from its first word */
  onRetry: () => void;
  handleRef: MutableRefObject<RevealHandle | null>;
  /** 0..1 loudness of the page's recorder right now (so a recorder that hears nothing / a recogniser that is deaf can be told apart) */
  getMicLevel: () => number;
  /** speech recognition cannot share the microphone with the recorder: the page stops the recorder and carries on without audio */
  onMicConflict: () => void;
  /** the recogniser hears the student but the recorder only gets silence */
  onAudioSilent: () => void;
  /** is the page's recorder still running (shown to the student) */
  audioOn: boolean;
  /** the recorder's own microphone track. Newer Chrome lets speech recognition listen to it, so recognising and recording
   *  share ONE microphone and the recitation keeps its audio. Older browsers ignore it (see onMicConflict). */
  getAudioTrack?: () => MediaStreamTrack | null;
}) {
  /* ── the words to grade, and the printed pages that hold them ─────────────────────────────────────────── */
  const ranges = useMemo(() => rangesOf(ayahs.map((a) => ({ surah: a.surah.number, ayah: a.numberInSurah }))), [ayahs]);
  const textWords = useMemo<RevealWord[]>(() => {
    const out: RevealWord[] = [];
    for (const a of ayahs) {
      buildWords([{ n: a.numberInSurah, text: refTokens(a.text).join(" ") }]).forEach((w) => out.push({ ...w, surah: a.surah.number }));
    }
    return out;
  }, [ayahs]);

  const [pages, setPages] = useState<number[]>([]);
  const [qcfLines, setQcfLines] = useState<GlyphLine[][]>([]);
  const [mushafFail, setMushafFail] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const pagesKey = pageNumbers.join(",");
  useEffect(() => {
    if (!ayahs.length || !pageNumbers.length) return;
    let alive = true;
    setMushafFail(false);
    (async () => {
      try {
        let lo = Math.min(...pageNumbers), hi = Math.max(...pageNumbers);
        const cache = new Map<number, GlyphLine[]>();
        for (let round = 0; round < 4; round++) {
          if (hi - lo + 1 > 12) throw new Error("range too long");
          const need: number[] = [];
          for (let p = lo; p <= hi; p++) if (!cache.has(p)) need.push(p);
          const got = await Promise.all(need.map(async (p) => {
            const [lines] = await Promise.all([getGlyphPage(p), loadGlyphFont(p)]);
            if (!lines) throw new Error(`page ${p}`);
            return [p, lines] as const;
          }));
          got.forEach(([p, lines]) => cache.set(p, lines));
          const nums = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
          const plan = buildQcfPlanRanges(nums.map((p) => cache.get(p)!), ranges);
          // a verse that runs over onto a neighbouring page → load that page too
          if (plan.needPrev && lo > 1 && round < 3) { lo--; continue; }
          if (plan.needNext && hi < 604 && round < 3) { hi++; continue; }
          if (!plan.words.length) throw new Error("no words");
          if (!alive) return;
          setPages(nums); setQcfLines(nums.map((p) => cache.get(p)!));
          return;
        }
      } catch (e) {
        console.warn("[read&reveal] printed pages unavailable:", e);
        if (alive) { setPages([]); setQcfLines([]); setMushafFail(true); }
      }
    })();
    return () => { alive = false; };
  }, [pagesKey, ayahs, ranges, reloadTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // the words the engine grades come from the SAME data the page is drawn with, so printed word N = heard word N
  const plan: QcfPlan | null = useMemo(
    () => (pages.length && qcfLines.length === pages.length ? buildQcfPlanRanges(qcfLines, ranges) : null),
    [pages, qcfLines, ranges],
  );
  const words = plan && plan.words.length ? plan.words : textWords;
  const wordsRef = useRef(words); wordsRef.current = words;
  const waitingPages = !textOnly && !mushafFail && !plan;

  /* ── session state ─────────────────────────────────────────────────────────────────────────────────── */
  const [rawView, setView] = useState<RevealState>(() => initialState(0));
  const view = useMemo(() => (rawView.status.length === words.length ? rawView : initialState(words.length)), [rawView, words.length]);
  const viewRef = useRef(view); viewRef.current = view;
  // Stuck on a word? Press and hold it on the page: it shows for 3 seconds, then blurs again so the reader carries on.
  const [peeked, setPeeked] = useState<Set<number>>(new Set());
  const peekTimers = useRef<Map<number, number>>(new Map());
  const peekWord = (i: number) => {
    const old = peekTimers.current.get(i); if (old !== undefined) window.clearTimeout(old);
    setPeeked((p) => new Set(p).add(i));
    peekTimers.current.set(i, window.setTimeout(() => {
      peekTimers.current.delete(i);
      setPeeked((p) => { const n = new Set(p); n.delete(i); return n; });
    }, 3000));
  };
  useEffect(() => () => { peekTimers.current.forEach((t) => window.clearTimeout(t)); peekTimers.current.clear(); }, []);
  const [error, setError] = useState<string | null>(null);
  const [note] = useState<string | null>(null);
  const [verseNote, setVerseNote] = useState<string | null>(null);
  const [bannerOpen, setBannerOpen] = useState(false);   // the mistake / notice banner stays hidden until the header badge is tapped
  const verseNoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const recRef = useRef<SRInstance | null>(null);
  const listeningRef = useRef(false);
  const committed = useRef<RevealState>(initialState(0));
  const processed = useRef(0);
  const lastFinal = useRef<string[]>([]);
  const dropRef = useRef<{ idx: number; n: number } | null>(null);   // words of the still-open recogniser result that belong to a verse the reader just restarted
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failStreak = useRef(0);          // recogniser failures in a row with no word heard in between
  const softNote = useRef(false);        // the banner currently shows a self-healing notice (e.g. connection lost)
  const heardLog = useRef<string[]>([]);
  const restarts = useRef<number[]>([]);
  const errBuzzed = useRef(0);
  const pendingErr = useRef<string | null>(null);
  const wake = useRef<{ release(): Promise<void> } | null>(null);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gotResults = useRef(0);          // recogniser results since the last (re)start
  const conflictHandled = useRef(false);
  const silentReported = useRef(false);
  const deafSecs = useRef(0);            // seconds the recorder heard speech while the recogniser heard nothing
  const mutedSecs = useRef(0);           // seconds the recogniser heard words while the recorder heard nothing
  const finishedRef = useRef(false);
  const pausedRef = useRef(paused); pausedRef.current = paused;

  // a fresh word list (pages finished loading) → start the exercise over (nothing has been recited yet at that point)
  useEffect(() => {
    committed.current = initialState(words.length);
    processed.current = 0; lastFinal.current = []; errBuzzed.current = 0; pendingErr.current = null;
    setView(cloneState(committed.current));
  }, [words]);

  const alarm = useCallback(() => {
    import("@/lib/ctcNative").then((m) => m.buzz([0, 500, 120, 500])).catch(() => { try { navigator.vibrate?.([500, 120, 500]); } catch { /* noop */ } });
    speakKhata();
  }, []);

  const hardStop = useCallback(() => {
    listeningRef.current = false;
    const r = recRef.current;
    recRef.current = null;
    if (r) { r.onresult = null; r.onerror = null; r.onend = null; try { r.abort(); } catch { /* noop */ } }
    try { sharedTrack.current?.stop(); } catch { /* noop */ }
    sharedTrack.current = null;
    wake.current?.release().catch(() => undefined); wake.current = null;
  }, []);

  /** Choose the recogniser alternative that advances the passage best (ar-SA often hears the right word as alt #2). */
  /** the words of result #idx that are new: without those thrown away by a verse restart, or repeated from the previous final result */
  function freshOf(idx: number, full: string[]): string[] {
    const d = dropRef.current;
    if (d && d.idx === idx) return full.slice(Math.min(d.n, full.length));
    return stripCumulative(lastFinal.current, full);
  }
  function pickAlt(res: SRResult, base: RevealState, final: boolean, idx: number) {
    let best: { full: string[]; fresh: string[] } | null = null;
    let bestGain = -Infinity;
    // Keep evaluating all recogniser alternatives, including interim updates. Arabic ASR often places
    // the correct Qur'anic word in alternative 2/3; trusting only alternative 0 creates false mistakes.
    const count = Math.max(1, res.length);
    for (let a = 0; a < count; a++) {
      const full = tokenize(res[a].transcript);
      const fresh = freshOf(idx, full);
      const gain = stateScore(feed(wordsRef.current, cloneState(base), fresh, final, true)) - stateScore(base);
      if (gain > bestGain) { bestGain = gain; best = { full, fresh }; }
    }
    return best ?? { full: [], fresh: [] };
  }

  function onResult(e: SREvent) {
    gotResults.current++; deafSecs.current = 0; failStreak.current = 0;
    if (softNote.current) { softNote.current = false; setVerseNote(null); }
    const res = e.results;
    const w = wordsRef.current;
    const c = committed.current;
    while (processed.current < res.length && res[processed.current].isFinal) {
      const pick = pickAlt(res[processed.current], c, true, processed.current);
      feed(w, c, pick.fresh, true, true);
      if (pick.full.length) { lastFinal.current = pick.full; heardLog.current.push(pick.fresh.join(" ")); }
      if (dropRef.current && dropRef.current.idx <= processed.current) dropRef.current = null;
      processed.current++;
    }
    let shown = c;
    if (processed.current < res.length) {
      shown = cloneState(c);
      for (let i = processed.current; i < res.length; i++) {
        const pick = pickAlt(res[i], shown, false, i);
        feed(w, shown, pick.fresh, false, true);
      }
    }
    setView(cloneState(shown));

    // A mistake seen in live (partial) text must show up in two consecutive updates (~0.3 s) before it buzzes,
    // so a half-heard word doesn't cause a false alarm; a mistake in committed text buzzes at once.
    if (shown.errors > errBuzzed.current) {
      const key = `${shown.cursor}:${shown.errors}`;
      if (shown === c || pendingErr.current === key) {
        // second mistake in the same verse → that verse must be recited again from its first word
        if (shown.blocked && shown.cursor < w.length) {
          const [va, vb] = verseRange(w, shown.cursor);
          if (verseRestartOn() && mistakesIn(shown, va, vb) >= 2) {
            // Keep everything heard so far — words still in the open result included — and wipe ONLY this verse. The recogniser is
            // left running (stopping and restarting it is what used to leave the microphone dead until Resume was pressed); the
            // words it has already heard for the bad attempt are simply ignored from here on.
            if (shown !== c) Object.assign(c, cloneState(shown));
            resetVerse(c, va, vb);
            if (processed.current < res.length) dropRef.current = { idx: processed.current, n: tokenize(res[processed.current][0].transcript).length };
            errBuzzed.current = c.errors; pendingErr.current = null;
            setView(cloneState(c)); setBannerOpen(false);
            setVerseNote(`أخطأتَ أكثر من مرة في الآية ${w[va].ayah} — أعد تلاوتها من أولها. ﴿وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا﴾`);
            if (verseNoteTimer.current) clearTimeout(verseNoteTimer.current);
            verseNoteTimer.current = setTimeout(() => setVerseNote(null), 8000);
            alarm();
            return;
          }
        }
        alarm(); errBuzzed.current = shown.errors; pendingErr.current = null;
      }
      else pendingErr.current = key;
    } else {
      pendingErr.current = null;
      if (shown === c) errBuzzed.current = c.errors;
    }
    if (summarize(c).done && !finishedRef.current) {
      finishedRef.current = true;
      hardStop();
      doneTimer.current = setTimeout(() => onFinishRef.current(), 900);   // let the last word appear, then finish
    }
  }
  const onFinishRef = useRef(onFinish); onFinishRef.current = onFinish;

  function spawn(SR: SRCtor) {
    const rec = new SR();
    rec.lang = "ar-SA"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 3;
    processed.current = 0; lastFinal.current = []; gotResults.current = 0; dropRef.current = null;
    rec.onresult = onResult;
    rec.onerror = (ev) => {
      if (ev.error === "audio-capture" && !conflictHandled.current && audioOnRef.current) {
        // the recorder holds the microphone and this phone will not share it: let the page release it, then listen again
        conflictHandled.current = true;
        hardStop();
        onMicConflict();
        retryListening(400);
        return;
      }
      // Permanent: the person said no. Only here does the reciter stop and ask for a manual resume.
      const fatal: Record<string, string> = {
        "not-allowed": "لم يُسمح باستخدام الميكروفون. اسمح به من إعدادات المتصفح أو التطبيق ثم اضغط استئناف.",
        "service-not-allowed": "خدمة التعرّف على الصوت غير متاحة على هذا الجهاز.",
      };
      const f = fatal[ev.error];
      if (f) { hardStop(); setError(f); onPause(); return; }
      // Everything else heals itself: a busy engine, a dropped connection, a silence time-out. Try again at once (a little slower
      // each time); only after many failures in a row with not one word heard in between is the reader paused, with a clear message.
      if (ev.error === "no-speech" || ev.error === "aborted") return;   // the session simply ends; onend restarts it
      failStreak.current++;
      if (failStreak.current > 12) {
        hardStop();
        setError(ev.error === "network" ? "انقطع الاتصال بالإنترنت. تحقّق من الشبكة ثم اضغط استئناف." : "تعذّر تشغيل الميكروفون. تأكّد أن تطبيقًا آخر لا يستخدمه ثم اضغط استئناف.");
        failStreak.current = 0; onPause();
        return;
      }
      if (ev.error === "network" && failStreak.current >= 2) { softNote.current = true; setVerseNote("انقطع الاتصال بالإنترنت — يُعاد الاتصال تلقائيًا، تابع التلاوة عند عودته."); }
      hardStop();
      retryListening(Math.min(2500, 250 * failStreak.current));
    };
    rec.onend = () => {
      if (!listeningRef.current || recRef.current !== rec) return;
      // The engine ends its session on silence — start the next one right away (no gap in which words could be lost).
      const now = Date.now();
      restarts.current = [...restarts.current.filter((x) => now - x < 4000), now];
      // Android's SpeechRecognizer ends short recognition sessions on its own (often after silence).
      // That is a recogniser lifecycle event, NOT proof that the page recorder lost the microphone.
      // Never stop the student's continuous MediaRecorder stream or call onMicConflict merely
      // because several recognition sessions ended close together.
      const rapidlyCycling = restarts.current.length > 5;
      const restartDelay = rapidlyCycling
        ? Math.min(700, 120 + (restarts.current.length - 5) * 100)
        : 40;
      if (rapidlyCycling && !softNote.current) {
        softNote.current = true;
        setVerseNote("يستمر التسجيل — يُعاد تشغيل التعرّف الصوتي تلقائيًا.");
      }
      setTimeout(() => { if (listeningRef.current && recRef.current === rec) spawn(SR); }, restartDelay);
    };
    recRef.current = rec;
    try {
      const src = audioOnRef.current && !conflictHandled.current ? getAudioTrackRef.current?.() ?? null : null;
      if (src && src.readyState === "live") {
        try { sharedTrack.current?.stop(); } catch { /* noop */ }   // a restart: let go of the previous copy
        const t = src.clone();               // the recorder keeps its own copy; this one belongs to the recogniser
        sharedTrack.current = t;
        rec.start(t);
      } else rec.start();
    } catch {
      // starting threw (engine still busy): same self-healing path
      failStreak.current++;
      hardStop();
      if (failStreak.current > 12) { setError("تعذّر تشغيل الميكروفون."); failStreak.current = 0; onPause(); }
      else retryListening(Math.min(2500, 250 * failStreak.current));
    }
  }
  /** start listening again shortly — unless the reader was paused / finished in the meantime */
  function retryListening(ms: number) {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => { retryTimer.current = null; if (!pausedRef.current && !finishedRef.current) begin(); }, ms);
  }
  const getAudioTrackRef = useRef(getAudioTrack); getAudioTrackRef.current = getAudioTrack;
  const sharedTrack = useRef<MediaStreamTrack | null>(null);
  const audioOnRef = useRef(audioOn); audioOnRef.current = audioOn;

  function begin() {
    const SR = getSR();
    if (!SR || !wordsRef.current.length) return;
    setError(null);
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; }
    hardStop();
    listeningRef.current = true; restarts.current = [];
    (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } })
      .wakeLock?.request("screen").then((l) => { wake.current = l; }).catch(() => undefined);
    spawn(SR);
  }

  // listen while the page's recorder runs and the recitation is not paused (and the printed pages are ready)
  const ready = !waitingPages && words.length > 0;
  useEffect(() => {
    if (!ready || finishedRef.current) return;
    if (paused) { if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null; } hardStop(); return; }
    failStreak.current = 0;
    warmKhata();
    begin();
    return () => hardStop();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, paused]);
  useEffect(() => () => { hardStop(); if (retryTimer.current) clearTimeout(retryTimer.current); if (doneTimer.current) clearTimeout(doneTimer.current); if (verseNoteTimer.current) clearTimeout(verseNoteTimer.current); }, [hardStop]);

  // Watchdog (1 s): tells apart "the recogniser is deaf" and "the recorder only gets silence" — the two ways the shared microphone can fail.
  useEffect(() => {
    const id = setInterval(() => {
      if (pausedRef.current || finishedRef.current || !listeningRef.current) return;
      const level = getMicLevel();
      if (audioOnRef.current && !conflictHandled.current) {
        deafSecs.current = level > 0.015 && gotResults.current === 0 ? deafSecs.current + 1 : level > 0.015 ? deafSecs.current : 0;
        if (deafSecs.current >= 6) {   // the recorder hears the student clearly, the recogniser nothing at all
          conflictHandled.current = true; hardStop(); onMicConflict();
          setTimeout(() => { if (!pausedRef.current && !finishedRef.current) begin(); }, 500);
        }
      }
      if (audioOnRef.current && !silentReported.current) {
        mutedSecs.current = gotResults.current > 0 && level < 0.004 ? mutedSecs.current + 1 : 0;
        if (mutedSecs.current >= 8) {  // the recogniser hears the student, the recorder gets silence
          silentReported.current = true; onAudioSilent();
        }
      }
    }, 1000);
    return () => clearInterval(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── the page asks for the grading ─────────────────────────────────────────────────────────────────── */
  useEffect(() => {
    handleRef.current = {
      finish: () => {
        finishedRef.current = true;
        hardStop();
        if (doneTimer.current) { clearTimeout(doneTimer.current); doneTimer.current = null; }
        const s = viewRef.current;
        const w = wordsRef.current;
        const sum = summarize(s);
        const checked = sum.total - sum.pending;
        if (checked === 0) { finishedRef.current = false; setError("لم تتلُ شيئًا بعد."); return null; }
        const g = gradeAgainstAyahs(ayahs, w, s);
        return { words: g.words, heard: g.heard, heardText: heardLog.current.join(" ").trim(), checked, mistakes: sum.wrong + sum.missed + sum.errors };
      },
    };
    return () => { handleRef.current = null; };
  }, [ayahs, handleRef, hardStop]);

  /* ── screen ────────────────────────────────────────────────────────────────────────────────────────── */
  const sum = summarize(view);
  const mistakes = view.errors;
  const skip = () => { const n = skipWord(words, committed.current); committed.current = n; setView(cloneState(n)); };
  const useText = textOnly || mushafFail;
  const blockedNow = view.blocked && !paused;
  const hasNotice = blockedNow || !!error || !!verseNote || !!note;
  // the banner closes by itself as soon as the reciter moves on (word corrected / skipped / verse restarted)
  useEffect(() => { setBannerOpen(false); }, [blockedNow, view.cursor]);

  return (
    <>
      <style>{`@keyframes rrShake { 0%,100%{transform:translateX(0)} 25%{transform:translateX(-5px)} 75%{transform:translateX(5px)} }`}</style>

      {/* header — back, title, the recording timer (and mistakes) in the middle, page dots on the title's second line */}
      <div style={{ position: "relative", flexShrink: 0, zIndex: 10 }}>
      <div style={{ background: `linear-gradient(160deg,${G1},${G2})`, padding: "8px 12px", display: "flex", alignItems: "center", gap: 10 }}>
        {backButton}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontWeight: 800, fontSize: 13, color: W, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</p>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2 }}>
            <span style={{ fontSize: 10, color: `${GOLD}cc`, whiteSpace: "nowrap" }}>{subtitle}</span>
            {dots && (
              <span style={{ display: "flex", gap: 3 }}>
                {Array.from({ length: dots.total }, (_, i) => (
                  <span key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: i < dots.idx ? PASS : i === dots.idx ? GOLD : "rgba(255,255,255,.25)" }} />
                ))}
              </span>
            )}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, flexShrink: 0 }}>
          <span style={{ padding: "3px 10px", borderRadius: 20, background: "#ecfdf3", border: `1px solid ${PASS}80`, fontSize: 13, fontWeight: 900, color: PASS, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
            {paused ? "⏸" : "🔴"} {fmt(recSecs)}
          </span>
          {(mistakes > 0 || hasNotice) && (
            <button type="button" onClick={hasNotice ? () => setBannerOpen((o) => !o) : undefined} disabled={!hasNotice} aria-expanded={bannerOpen}
              aria-label={bannerOpen ? "Hide message" : "Show message"}
              style={{ padding: "1px 8px", borderRadius: 20, fontSize: 10, fontWeight: 800, background: "#FEE2E2", color: "#B91C1C", border: "1px solid #FCA5A5", whiteSpace: "nowrap", fontFamily: "inherit", cursor: hasNotice ? "pointer" : "default", opacity: 1 }}>
              ⚠ {mistakes > 0 ? `${mistakes} ${mistakes === 1 ? "mistake" : "mistakes"}` : "تنبيه"}{hasNotice ? (bannerOpen ? " ▴" : " ▾") : ""}
            </button>
          )}
        </div>
      </div>

      {/* hidden until the header badge is tapped; takes over the header bar so it never covers the Mushaf page */}
      {bannerOpen && hasNotice && (
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, minHeight: "100%", boxSizing: "border-box", zIndex: 20, display: "flex", alignItems: "center", padding: "5px 8px", background: `linear-gradient(160deg,${G1},${G2})` }}>
          {blockedNow ? (
            <div role="alert" style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "5px 8px", borderRadius: 12, background: "#FEF2F2", border: "2px solid #F87171", animation: "rrShake .35s" }}>
              <span style={{ fontFamily: "'Amiri',serif", fontWeight: 900, fontSize: 24, color: "#B91C1C", lineHeight: 1 }}>خطأ</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: 700, color: "#7F1D1D", lineHeight: 1.3 }}>
                انطق هذه الكلمة صحيحة لتتابع — أو اضغط مطوّلًا على الكلمة الحمراء في الصفحة لتظهر ٣ ثوانٍ.
              </span>
              <button onClick={skip}
                style={{ flexShrink: 0, height: 32, padding: "0 10px", borderRadius: 10, border: "1px solid #FCA5A5", background: W, color: "#991B1B", fontWeight: 800, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
                تخطَّ
              </button>
            </div>
          ) : error ? (
            <div role="alert" style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 12, background: "#FEF2F2", border: "1px solid #FCA5A5", color: "#991B1B", fontSize: 12, fontWeight: 600 }}>
              <AlertCircle size={16} style={{ flexShrink: 0 }} /> <span dir="rtl" style={{ flex: 1, fontFamily: ARABIC, fontSize: 15, lineHeight: 1.5 }}>{error}</span>
            </div>
          ) : (
            <div style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 12, background: "#FFFBEB", border: "1px solid #FCD34D", color: "#92400E", fontSize: 12, fontWeight: 600 }}>
              <MicOff size={16} style={{ flexShrink: 0 }} /> <span dir="rtl" style={{ flex: 1, fontFamily: ARABIC, fontSize: 15, lineHeight: 1.5 }}>{verseNote ?? note}</span>
            </div>
          )}
        </div>
      )}
      </div>

      {/* the printed Mushaf page(s): only today's assigned verses are covered / uncovered */}
      <div style={{ flex: 1, minHeight: 0, position: "relative", background: "#fff", overflow: "hidden" }}>
        {useText ? (
          <TextReader words={words} view={view} mode="word" fontSize={32} started showAll={false} hintOn={false}
            peeked={peeked} onPeek={peekWord} peekMode="longpress" showBism={false} />
        ) : waitingPages ? (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
            <Loader2 size={30} color={GOLD} className="animate-spin" />
          </div>
        ) : (
          <QcfMushafReveal pageNumbers={pages} pages={qcfLines} plan={plan!} view={view} started showAll={false}
            mode="word" hintOn={false} peeked={peeked} onPeek={peekWord} peekMode="longpress" fit showContext={showContext} contextVerses={contextVerses} hideOutside={hideOutside} />
        )}
        {mushafFail && (
          <button onClick={() => setReloadTick((n) => n + 1)}
            style={{ position: "absolute", top: 8, insetInlineStart: 8, zIndex: 5, padding: "6px 12px", borderRadius: 10, border: "1px solid #FCA5A5", background: "#FEF2F2", color: "#991B1B", fontWeight: 800, fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}>
            Printed page didn't load — tap to retry
          </button>
        )}
      </div>

      {/* bottom controls — slim, so the printed page gets the room */}
      <div style={{ padding: "6px 12px", paddingBottom: "max(6px, env(safe-area-inset-bottom))", background: W, borderTop: `1px solid ${BRD}`, flexShrink: 0 }}>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={paused ? onResume : onPause}
            style={{ flexShrink: 0, minWidth: 92, height: 42, padding: "0 12px", borderRadius: 12, cursor: "pointer", border: `1.5px solid ${paused ? PASS : BRD}`,
              background: paused ? `linear-gradient(135deg,${G2},${G3})` : W, color: paused ? W : G1, fontWeight: 900, fontSize: 13,
              display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontFamily: "inherit", whiteSpace: "nowrap" }}>
            {paused ? <><Play size={15} /> Resume</> : <><Pause size={15} /> Pause</>}
          </button>
          <button onClick={onFinish} disabled={sum.total - sum.pending === 0}
            style={{ flex: 1, minWidth: 0, height: 42, padding: "0 10px", borderRadius: 12, border: "none", cursor: "pointer", background: FAIL, color: W, fontWeight: 900, fontSize: 13,
              opacity: sum.total - sum.pending === 0 ? 0.55 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontFamily: "inherit", whiteSpace: "nowrap" }}>
            <MicOff size={15} /> Finished — Evaluate
          </button>
          <button onClick={onRetry} aria-label="Retry — start this page again" title="Retry"
            style={{ flexShrink: 0, width: 42, height: 42, borderRadius: 12, cursor: "pointer", border: `1.5px solid ${BRD}`, background: W, color: G1,
              display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "inherit" }}>
            <RotateCcw size={18} />
          </button>
        </div>
      </div>
    </>
  );
}

