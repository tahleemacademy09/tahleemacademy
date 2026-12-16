// Ramadan Read & Reveal — printed Madinah Mushaf, matching Daily Hifdh Revision.
// The selected passage stays in its original QCF page positions. In ayah mode,
// a complete verse comes into focus only after its words have been recited correctly.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Info, Loader2, Mic, MicOff, Pause, RotateCcw, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getGlyphPage, loadGlyphFont, type GlyphLine } from "@/components/quran/mushafGlyphs";
import { buildQcfPlanRanges, rangesOf, type QcfPlan } from "@/lib/qcfPlan";
import { cloneState, feed, initialState, stateScore, stripCumulative, summarize, tokenize, type RevealState } from "@/lib/revealEngine";
import { getSpeechCtor, type SpeechEvent, type SpeechInstance } from "@/lib/nativeSpeech";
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
  const [pageVisible, setPageVisible] = useState(true);
  const [showInfo, setShowInfo] = useState(false);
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

  const sum = summarize(view);
  return (
    <div className="fixed inset-0 z-[70] flex flex-col" style={{ background: "#fffdf8", color: G1 }}>
      <header className="flex items-center gap-2 px-3 py-2" style={{ background: G1, color: "#fff", paddingTop: "max(8px, env(safe-area-inset-top))" }}>
        <button onClick={() => { stop(); onClose(); }} aria-label={t("Close", "إغلاق")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><X size={18}/></button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold">{title}</p>
          <p className="truncate text-[11px]" style={{ color: "rgba(255,255,255,.72)" }}>{sum.total - sum.pending}/{sum.total} {t("words", "كلمة")}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button onClick={() => setShowInfo(true)} aria-label={t("Information", "معلومات")} title={t("Information", "معلومات")} className="grid h-9 w-9 place-items-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><Info size={17}/></button>
          <button onClick={() => setPageVisible(v => !v)} aria-label={pageVisible ? t("Hide student page", "إخفاء صفحة الطالب") : t("Show student page", "إظهار صفحة الطالب")} title={t("Show as student", "عرض كما يراه الطالب")} className="grid h-9 w-9 place-items-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}>{pageVisible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
          <button onClick={listening ? pause : start} disabled={loading || !plan || sum.done} aria-label={listening ? t("Pause", "إيقاف") : t("Start reciting", "ابدأ التلاوة")} className="grid h-9 w-9 place-items-center rounded-full disabled:opacity-40" style={{ background: listening ? "rgba(255,255,255,.22)" : G3, color: "#fff" }}>{listening ? <Pause size={17}/> : <Mic size={17}/>}</button>
          <button onClick={finish} disabled={loading || !plan} aria-label={t("Finish", "إنهاء")} className="grid h-9 w-9 place-items-center rounded-full disabled:opacity-40" style={{ background: "#b91c1c", color: "#fff" }}><MicOff size={16}/></button>
          <button onClick={retry} aria-label={t("Start again", "ابدأ من جديد")} className="grid h-9 w-9 place-items-center rounded-full" style={{ background: "rgba(255,255,255,.12)" }}><RotateCcw size={16}/></button>
        </div>
      </header>
      {error && <div className="shrink-0 px-3 py-1.5 text-center text-xs font-semibold text-red-700" style={{ background: "#fff1f0" }}>{error}</div>}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {!pageVisible ? <div className="grid h-full place-items-center text-sm" style={{ color: "#64748b" }}>{t("Student Quran page is hidden", "صفحة القرآن مخفية")}</div>
          : loading ? <div className="grid h-full place-items-center"><Loader2 className="animate-spin" color={GOLD}/></div>
          : pageError ? <div className="grid h-full place-items-center p-6 text-center text-sm text-red-700">{pageError}</div>
          : plan ? <QcfMushafReveal pageNumbers={pages} pages={lines} plan={plan} view={view} started={true} showAll={false} mode="word" hintOn={false} peeked={new Set()} onPeek={() => {}} fit={false} peekMode="tap" showContext={false} concealPage={true}/>
          : null}
      </div>
      {showInfo && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/45 p-4" onClick={() => setShowInfo(false)}>
          <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-extrabold">{t("Memorisation guide", "إرشادات الحفظ")}</p>
              <button onClick={() => setShowInfo(false)} aria-label={t("Close", "إغلاق")} className="grid h-8 w-8 place-items-center rounded-full bg-slate-100"><X size={16}/></button>
            </div>
            <p className="text-xs leading-6 text-slate-700">{t("Only the selected verses are shown on the printed Mushaf page. Other verses remain hidden. Start reciting and each correctly recited word is revealed in its original position, following the same word-by-word method as Daily Hifdh Revision. This exercise is limited to the verses selected for memorisation or revision.", "تظهر الآيات المحددة فقط في صفحة المصحف، وتبقى الآيات الأخرى مخفية. ابدأ التلاوة لتظهر كل كلمة بعد قراءتها بشكل صحيح في موضعها الأصلي، بالطريقة نفسها المستخدمة في المراجعة اليومية للحفظ. يقتصر هذا التدريب على الآيات المحددة للحفظ أو المراجعة.")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
