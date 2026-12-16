// Ramadan Read & Reveal — printed Madinah Mushaf, matching Daily Hifdh Revision.
// The selected passage stays in its original QCF page positions. In ayah mode,
// a complete verse comes into focus only after its words have been recited correctly.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Mic, MicOff, Pause, Play, RotateCcw, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getGlyphPage, loadGlyphFont, type GlyphLine } from "@/components/quran/mushafGlyphs";
import { buildQcfPlanRanges, rangesOf, type QcfPlan } from "@/lib/qcfPlan";
import { cloneState, feed, initialState, stateScore, stripCumulative, summarize, tokenize, type RevealState } from "@/lib/revealEngine";
import { getSpeechCtor, type SpeechEvent, type SpeechInstance, type SpeechResult } from "@/lib/nativeSpeech";
import type { RevealAyah } from "@/lib/revealGrading";
import type { RevealResult } from "./RevealText";
import QcfMushafReveal from "@/components/hifdh/QcfMushafReveal";

const G1 = "#0f2d1f", G3 = "#276749", GOLD = "#c9a84c";
type Props = {
  ayahs: RevealAyah[];
  pageNumbers: number[];
  title: string;
  subtitle: string;
  onFinish: (result: RevealResult) => void;
  onClose: () => void;
};

export default function MushafReveal({ ayahs, pageNumbers, title, subtitle, onFinish, onClose }: Props) {
  const { t } = useLanguage();
  const ranges = useMemo(() => rangesOf(ayahs.map(a => ({ surah: a.surah.number, ayah: a.numberInSurah }))), [ayahs]);
  const [pages, setPages] = useState<number[]>([]);
  const [lines, setLines] = useState<GlyphLine[][]>([]);
  const [plan, setPlan] = useState<QcfPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [view, setView] = useState<RevealState>(() => initialState(0));
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const rec = useRef<SpeechInstance | null>(null);
  const active = useRef(false);
  const committed = useRef<RevealState>(initialState(0));
  const processed = useRef(0);
  const lastFinal = useRef<string[]>([]);
  const wordsRef = useRef(plan?.words ?? []);
  wordsRef.current = plan?.words ?? [];

  useEffect(() => {
    let alive = true;
    setLoading(true); setPageError("");
    (async () => {
      try {
        let lo = Math.min(...pageNumbers), hi = Math.max(...pageNumbers);
        if (!Number.isFinite(lo) || !Number.isFinite(hi)) throw new Error("No Mushaf page was assigned.");
        const cache = new Map<number, GlyphLine[]>();
        for (let round = 0; round < 4; round++) {
          if (hi - lo + 1 > 12) throw new Error("The selected passage spans too many pages.");
          const needed = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter(p => !cache.has(p));
          const got = await Promise.all(needed.map(async p => {
            const [glyphs] = await Promise.all([getGlyphPage(p), loadGlyphFont(p)]);
            if (!glyphs?.length) throw new Error("A Mushaf page could not be loaded.");
            return [p, glyphs] as const;
          }));
          got.forEach(([p, glyphs]) => cache.set(p, glyphs));
          const nums = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
          const nextPlan = buildQcfPlanRanges(nums.map(p => cache.get(p)!), ranges);
          if (nextPlan.needPrev && lo > 1 && round < 3) { lo--; continue; }
          if (nextPlan.needNext && hi < 604 && round < 3) { hi++; continue; }
          if (!nextPlan.words.length) throw new Error("The assigned verses could not be matched to the Mushaf page.");
          if (!alive) return;
          const nextLines = nums.map(p => cache.get(p)!);
          setPages(nums); setLines(nextLines); setPlan(nextPlan);
          const initial = initialState(nextPlan.words.length);
          committed.current = initial; setView(cloneState(initial));
          setLoading(false);
          return;
        }
        throw new Error("The complete Mushaf passage could not be loaded.");
      } catch (e) {
        if (alive) { setPageError(e instanceof Error ? e.message : "Unable to load the Mushaf page."); setLoading(false); }
      }
    })();
    return () => { alive = false; };
  }, [pageNumbers.join(","), ranges]);

  const stop = useCallback(() => {
    active.current = false;
    const r = rec.current; rec.current = null;
    if (r) { r.onresult = null; r.onerror = null; r.onend = null; try { r.abort(); } catch { /* noop */ } }
    setListening(false);
  }, []);

  const finishNow = useCallback((state: RevealState) => {
    stop();
    const s = summarize(state);
    onFinish({ score: s.total ? Math.round((s.score / s.total) * 100) : 0, mistakes: state.errors, checked: s.total - s.pending, total: s.total });
  }, [onFinish, stop]);

  const handleResult = useCallback((e: SpeechEvent) => {
    const currentWords = wordsRef.current;
    const next = committed.current;
    const results = e.results;
    while (processed.current < results.length && results[processed.current].isFinal) {
      const result = results[processed.current];
      let best: { full: string[]; fresh: string[] } = { full: [], fresh: [] };
      let bestGain = -Infinity;
      for (let i = 0; i < Math.max(1, result.length); i++) {
        const full = tokenize(result[i].transcript);
        const fresh = stripCumulative(lastFinal.current, full);
        const candidate = feed(currentWords, cloneState(next), fresh, true, true);
        const gain = stateScore(candidate) - stateScore(next);
        if (gain > bestGain) { bestGain = gain; best = { full, fresh }; }
      }
      feed(currentWords, next, best.fresh, true, true);
      if (best.full.length) lastFinal.current = best.full;
      processed.current++;
    }
    let shown = cloneState(next);
    for (let i = processed.current; i < results.length; i++) {
      const result = results[i];
      const transcript = result[0]?.transcript ?? "";
      feed(currentWords, shown, stripCumulative(lastFinal.current, tokenize(transcript)), false, true);
    }
    committed.current = next;
    setView(cloneState(shown));
    if (summarize(next).done) finishNow(next);
  }, [finishNow]);

  const spawn = useCallback(() => {
    const SR = getSpeechCtor();
    if (!SR || !active.current) { setError(t("Speech recognition is not available. Please use Chrome or the Android app.", "التعرف على الصوت غير متاح. استخدم Chrome أو تطبيق أندرويد.")); stop(); return; }
    const r: SpeechInstance = new SR();
    r.lang = "ar-SA"; r.continuous = true; r.interimResults = true; r.maxAlternatives = 3;
    processed.current = 0; lastFinal.current = [];
    r.onresult = handleResult;
    r.onerror = (ev) => {
      if (["not-allowed", "service-not-allowed", "audio-capture"].includes(ev.error)) {
        setError(t("Microphone access failed. Check the app's microphone permission.", "تعذر الوصول إلى الميكروفون. تحقق من إذن الميكروفون."));
        stop();
      }
    };
    r.onend = () => { if (active.current && rec.current === r) window.setTimeout(() => { if (active.current) spawn(); }, 250); };
    rec.current = r;
    try { r.start(); } catch { setError(t("Could not start the microphone.", "تعذر تشغيل الميكروفون.")); stop(); }
  }, [handleResult, stop, t]);

  const start = () => {
    if (!plan) return;
    setError(""); active.current = true; setListening(true); spawn();
  };
  const pause = () => stop();
  const retry = () => {
    stop();
    if (!plan) return;
    const initial = initialState(plan.words.length);
    committed.current = initial; setView(cloneState(initial)); setError("");
    processed.current = 0; lastFinal.current = [];
  };
  const finish = () => finishNow(committed.current);

  useEffect(() => () => {
    active.current = false;
    const r = rec.current; rec.current = null;
    if (r) { r.onresult = null; r.onerror = null; r.onend = null; try { r.abort(); } catch { /* noop */ } }
  }, []);

  const started = listening || view.cursor > 0 || view.status.some(s => s !== "pending");
  const sum = summarize(view);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col" style={{ background: "#fffdf8", color: G1 }}>
      <header className="flex items-center gap-2 px-3 py-2" style={{ background: G1, color: "#fff", paddingTop: "max(8px, env(safe-area-inset-top))" }}>
        <button onClick={() => { stop(); onClose(); }} aria-label={t("Close", "إغلاق")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><X size={18}/></button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">{title}</p>
          <p className="truncate text-[11px]" style={{ color: "rgba(255,255,255,.72)" }}>{subtitle} · {t("Verse-by-verse reveal", "إظهار آية بعد آية")} · {sum.total - sum.pending}/{sum.total}</p>
        </div>
        <button onClick={retry} aria-label={t("Start again", "ابدأ من جديد")} className="grid h-10 w-10 place-items-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><RotateCcw size={17}/></button>
      </header>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {loading ? <div className="grid h-full place-items-center"><Loader2 className="animate-spin" color={GOLD}/></div>
          : pageError ? <div className="grid h-full place-items-center p-6 text-center text-sm text-red-700">{pageError}</div>
          : plan ? <QcfMushafReveal pageNumbers={pages} pages={lines} plan={plan} view={view} started={started} showAll={false} mode="ayah" hintOn={false} peeked={new Set()} onPeek={() => {}} fit={false} peekMode="tap" showContext={false}/>
          : null}
      </div>
      <footer className="shrink-0 border-t px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3" style={{ borderColor: "#e5ddd3", background: "#fffdf8" }}>
        {error && <p className="mb-2 text-center text-xs font-semibold text-red-700">{error}</p>}
        <div className="mb-2 flex items-center justify-between text-xs" style={{ color: "#64748b" }}>
          <span>{t("Verses revealed", "الآيات الظاهرة")}: {plan ? new Set(plan.words.filter((_, i) => view.status[i] !== "pending").map(w => `${w.surah}:${w.ayah}`)).size : 0}/{ayahs.length}</span>
          <span>{t("Mistakes", "الأخطاء")}: {view.errors}</span>
        </div>
        <div className="flex gap-2">
          <button onClick={listening ? pause : start} disabled={loading || !plan || sum.done} className="flex flex-1 items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-extrabold disabled:opacity-50" style={{ background: listening ? "#fff" : G3, color: listening ? G1 : "#fff", border: listening ? "1px solid #d8d1c3" : "none" }}>
            {listening ? <><Pause size={17}/>{t("Pause", "إيقاف")}</> : <><Mic size={17}/>{t("Start reciting", "ابدأ التلاوة")}</>}
          </button>
          <button onClick={finish} disabled={loading || !plan} className="flex flex-1 items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-extrabold disabled:opacity-50" style={{ background: "#b91c1c", color: "#fff" }}><MicOff size={17}/>{t("Finish", "إنهاء")}</button>
        </div>
      </footer>
    </div>
  );
}
