// RevealText — Read & Reveal for ANY Arabic text (Qur'an verses, a hadith, a matn).
// The text is hidden; each word appears as the student recites it. Strict: a wrong / skipped word buzzes and waits for the fix.
// Same engine as the Daily Hifdh Revision (revealEngine) and the same recogniser (nativeSpeech). Returns a 0-100 score.
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Loader2, Lightbulb, MicOff, Pause, Play, RotateCcw, SkipForward, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getSpeechCtor, type SpeechEvent, type SpeechInstance, type SpeechResult } from "@/lib/nativeSpeech";
import {
  buildWords, cloneState, feed, initialState, skipWord, stateScore, stripCumulative, summarize, tokenize, type RevealState,
} from "@/lib/revealEngine";
import { toPercent } from "@/lib/ramadanMemo";

const G1 = "#0f2d1f", G3 = "#276749", GOLD = "#c9a84c";
const ARABIC = "'Amiri Quran','Amiri','Noto Naskh Arabic',serif";
const WCOL = { ok: "#0f2d1f", close: "#b45309", wrong: "#dc2626", missed: "#dc2626", pending: "#0f2d1f" } as const;

export interface RevealResult { score: number; mistakes: number; checked: number; total: number }
export const revealSupported = (): boolean => getSpeechCtor() !== null;

export default function RevealText({ parts, title, onFinish, onClose }: {
  parts: { n: number; text: string }[]; title: string; onFinish: (r: RevealResult) => void; onClose: () => void;
}) {
  const { t, dir } = useLanguage();
  const words = useMemo(() => buildWords(parts), [parts]);
  const wordsRef = useRef(words); wordsRef.current = words;
  const [view, setView] = useState<RevealState>(() => initialState(words.length));
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [peeked, setPeeked] = useState<Set<number>>(new Set());
  const committed = useRef<RevealState>(initialState(words.length));
  const rec = useRef<SpeechInstance | null>(null);
  const on = useRef(false);
  const processed = useRef(0);
  const lastFinal = useRef<string[]>([]);
  const buzzed = useRef(0);
  const restarts = useRef<number[]>([]);
  const supported = useMemo(() => revealSupported(), []);

  const stop = useCallback(() => {
    on.current = false;
    const r = rec.current; rec.current = null;
    if (r) { r.onresult = null; r.onerror = null; r.onend = null; try { r.abort(); } catch { /* noop */ } }
    setListening(false);
  }, []);
  useEffect(() => () => stop(), [stop]);

  const alarm = () => { try { navigator.vibrate?.([300, 100, 300]); } catch { /* noop */ } };

  const finishNow = useCallback((st: RevealState) => {
    stop();
    const s = summarize(st);
    onFinish({ score: toPercent(s.score), mistakes: st.errors, checked: s.total - s.pending, total: s.total });
  }, [onFinish, stop]);

  function pick(res: SpeechResult, base: RevealState, final: boolean) {
    let best = { full: [] as string[], fresh: [] as string[] }, gainBest = -Infinity;
    for (let a = 0; a < (final ? res.length : 1); a++) {
      const full = tokenize(res[a].transcript), fresh = stripCumulative(lastFinal.current, full);
      const gain = stateScore(feed(wordsRef.current, cloneState(base), fresh, final, true)) - stateScore(base);
      if (gain > gainBest) { gainBest = gain; best = { full, fresh }; }
    }
    return best;
  }
  function onResult(e: SpeechEvent) {
    const res = e.results, w = wordsRef.current, c = committed.current;
    while (processed.current < res.length && res[processed.current].isFinal) {
      const p = pick(res[processed.current], c, true);
      feed(w, c, p.fresh, true, true);
      if (p.full.length) lastFinal.current = p.full;
      processed.current++;
    }
    let shown = c;
    if (processed.current < res.length) {
      shown = cloneState(c);
      for (let i = processed.current; i < res.length; i++) feed(w, shown, stripCumulative(lastFinal.current, tokenize(res[i][0].transcript)), false, true);
    }
    setView(cloneState(shown));
    if (shown.errors > buzzed.current) { alarm(); buzzed.current = shown.errors; }
    if (summarize(c).done) setTimeout(() => finishNow(c), 700);
  }
  function spawn(SR: NonNullable<ReturnType<typeof getSpeechCtor>>) {
    const r = new SR();
    r.lang = "ar-SA"; r.continuous = true; r.interimResults = true; r.maxAlternatives = 3;
    processed.current = 0; lastFinal.current = [];
    r.onresult = onResult;
    r.onerror = (ev) => {
      const fatal: Record<string, [string, string]> = {
        "not-allowed": ["Microphone permission was denied. Allow it in settings and reload.", "تم رفض إذن الميكروفون. اسمح به من الإعدادات ثم أعد التحميل."],
        "audio-capture": ["No microphone found, or another app is using it.", "لا يوجد ميكروفون أو أن تطبيقًا آخر يستخدمه."],
        "network": ["Speech recognition needs an internet connection.", "التعرّف على الصوت يحتاج إلى اتصال بالإنترنت."],
      };
      const f = fatal[ev.error];
      if (f) { stop(); setError(t(f[0], f[1])); }
    };
    r.onend = () => {
      if (!on.current || rec.current !== r) return;
      const now = Date.now();
      restarts.current = [...restarts.current.filter((x) => now - x < 4000), now];
      if (restarts.current.length > 5) { stop(); setError(t("Recognition keeps stopping. Press Start to try again.", "توقّف التعرّف مرارًا. اضغط ابدأ للمحاولة من جديد.")); return; }
      setTimeout(() => { if (on.current && rec.current === r) spawn(SR); }, 200);
    };
    rec.current = r;
    try { r.start(); } catch { stop(); setError(t("Could not start the microphone.", "تعذّر تشغيل الميكروفون.")); }
  }
  const start = () => {
    const SR = getSpeechCtor();
    if (!SR) { setError(t("Speech recognition is not available here. Use Chrome, or the Android app.", "التعرّف على الصوت غير متاح هنا. استخدم Chrome أو تطبيق أندرويد.")); return; }
    setError(null); on.current = true; restarts.current = []; setListening(true); spawn(SR);
  };
  const apply = (s: RevealState) => { committed.current = s; setView(cloneState(s)); };
  const restart = () => { stop(); buzzed.current = 0; apply(initialState(words.length)); setPeeked(new Set()); };
  const sum = summarize(view);
  const started = listening || sum.total - sum.pending > 0;

  return (
    <div dir={dir} className="fixed inset-0 z-[70] flex flex-col" style={{ background: "#fffdf5", color: G1 }}>
      <div className="flex items-center gap-2 px-3 pb-2 pt-[max(0.6rem,env(safe-area-inset-top))]" style={{ background: G1, color: "#fff" }}>
        <button onClick={() => { stop(); onClose(); }} aria-label={t("Close", "إغلاق")} className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><X size={18} /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">{title}</p>
          <p className="text-[11px]" style={{ color: "rgba(255,255,255,.7)" }}>{sum.total - sum.pending}/{sum.total} · {t("mistakes", "أخطاء")} {view.errors}</p>
        </div>
        <button onClick={restart} aria-label={t("Start again", "ابدأ من جديد")} className="flex h-10 w-10 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><RotateCcw size={17} /></button>
      </div>

      <div className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div dir="rtl" style={{ fontFamily: ARABIC, fontSize: 30, lineHeight: 2.3, textAlign: "justify", textAlignLast: "right" }}>
          {words.map((w, i) => {
            const st = view.status[i], graded = st !== "pending", cur = started && i === view.cursor, bad = cur && view.blocked;
            const open = !started || graded || peeked.has(i);
            const style: CSSProperties = { borderRadius: 6, transition: "color .2s, text-shadow .2s", cursor: graded ? "default" : "pointer" };
            if (!open) { style.color = "transparent"; style.textShadow = "0 0 9px rgba(0,0,0,.5)"; } else style.color = WCOL[st];
            if (graded && st !== "ok") { style.textDecorationLine = "underline"; style.textDecorationStyle = "wavy"; style.textDecorationColor = WCOL[st]; }
            if (peeked.has(i) && !graded) style.outline = "2px dashed #d97706";
            if (cur) style.background = "#fff2bf";
            if (bad) { style.background = "#fecaca"; style.outline = "2px solid #dc2626"; }
            return (
              <span key={i} data-w={i} style={style}
                onClick={() => { if (started && !graded) setPeeked((p) => new Set(p).add(i)); }}>{w.text}{" "}</span>
            );
          })}
        </div>
        {hint && view.cursor < words.length && (
          <p className="mt-3 text-center text-2xl" dir="rtl" style={{ fontFamily: ARABIC, color: "#b45309" }}>{words[view.cursor].text.slice(0, 2)}…</p>
        )}
      </div>

      {error && <p role="alert" className="mx-4 mb-2 flex items-center gap-2 rounded-xl bg-red-50 p-3 text-xs font-bold text-red-700"><MicOff size={15} />{error}</p>}
      {!supported && <p className="mx-4 mb-2 rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">{t("Live recognition isn't available in this browser — use Chrome over HTTPS or the Android app.", "التعرّف المباشر غير متاح في هذا المتصفح — استخدم Chrome أو تطبيق أندرويد.")}</p>}

      <div className="flex items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
        <button onClick={() => setHint((h) => !h)} aria-label={t("Hint", "تلميح")} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border" style={{ borderColor: "#e5ddd3", background: hint ? "#fef3c7" : "#fff" }}><Lightbulb size={19} color="#b45309" /></button>
        <button onClick={() => apply(skipWord(words, committed.current))} disabled={sum.done} aria-label={t("Skip word", "تخطّي الكلمة")} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border disabled:opacity-40" style={{ borderColor: "#e5ddd3", background: "#fff" }}><SkipForward size={19} /></button>
        {listening
          ? <button onClick={stop} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-black text-white" style={{ background: "#b45309" }}><Pause size={17} />{t("Pause", "إيقاف مؤقت")}</button>
          : <button onClick={start} disabled={!supported} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-black text-white disabled:opacity-50" style={{ background: G3 }}><Play size={17} />{started ? t("Resume", "متابعة") : t("Start reciting", "ابدأ التلاوة")}</button>}
        <button onClick={() => { if (sum.total - sum.pending === 0) { setError(t("Nothing has been recited yet.", "لم تُقرأ أي كلمة بعد.")); return; } committed.current = cloneState(view); finishNow(committed.current); }}
          className="flex h-12 shrink-0 items-center justify-center rounded-2xl px-4 text-sm font-black" style={{ background: GOLD, color: "#422006" }}>{t("Finish", "إنهاء")}</button>
      </div>
      {listening && <Loader2 className="pointer-events-none absolute right-3 top-16 animate-spin" size={14} color={GOLD} />}
    </div>
  );
}
