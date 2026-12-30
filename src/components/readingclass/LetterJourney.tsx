import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";

const LETTERS: [string, string][] = "ا Alif,ب Ba,ت Ta,ث Tha,ج Jim,ح Ha,خ Kha,د Dal,ذ Dhal,ر Ra,ز Zay,س Sin,ش Shin,ص Sad,ض Dad,ط Taa,ظ Zaa,ع Ayn,غ Ghayn,ف Fa,ق Qaf,ك Kaf,ل Lam,م Mim,ن Nun,ه Haa,و Waw,ي Ya"
  .split(",").map((x) => x.split(" ") as [string, string]);
const NO_JOIN = "ادذرزو"; // these never connect to the letter after them
const LETTER_NAME = new Map(LETTERS.map(([letter, name]) => [letter, name]));
const transliterate = (word: string) => word.split("").map((letter) => LETTER_NAME.get(letter) ?? letter).join(" · ");

const Z = "\u200D";
const FORMS = { start: (l: string) => l + Z, middle: (l: string) => Z + l + Z, end: (l: string) => Z + l };
const WORDS = ["كتب", "قلم", "بيت", "علم", "جلس", "فتح", "خلق", "نصر", "سمع", "حمد"];
const ar = { fontFamily: "Amiri, 'Noto Naskh Arabic', serif" };
const shuffle = <T,>(a: T[]) => a.map((v) => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const primary = "min-h-9 w-full shrink-0 rounded-xl bg-emerald-800 px-3 text-sm font-bold text-white";
const tile = "rounded-2xl border-2 border-emerald-900/10 bg-white p-3 text-center";

type Q = { prompt: string; answer: string; options: string[]; ask: string; arabicOptions?: boolean };
const pick = (answer: string, pool: string[]) => shuffle([answer, ...shuffle(pool.filter((p) => p !== answer)).slice(0, 3)]);

function questions(stage: number): Q[] {
  if (stage === 1) return shuffle(LETTERS).map(([l, n]) => ({ prompt: l, answer: n, ask: "What is this letter?", options: pick(n, LETTERS.map((x) => x[1])) }));
  if (stage < 5) {
    const form = stage === 2 ? FORMS.start : stage === 3 ? FORMS.middle : FORMS.end;
    const pool = LETTERS.map((x) => x[0]).filter((l) => stage === 4 || !NO_JOIN.includes(l));
    const name = (letter: string) => LETTER_NAME.get(letter) ?? letter;
    return shuffle(pool).map((l) => ({
      prompt: form(l), answer: name(l), ask: "Which letter is this in its normal shape?",
      options: pick(name(l), pool.map(name)),
    }));
  }
  const split = (w: string) => w.split("").join("  ");
  const wordNames = WORDS.map(transliterate);
  return shuffle(WORDS).map((w, i) => i % 2
    ? { prompt: split(w), answer: transliterate(w), ask: "Join these letters. Which word do they make?", options: pick(transliterate(w), wordNames) }
    : { prompt: w, answer: transliterate(w), ask: "Split this word. Which letters are in it?", options: pick(transliterate(w), wordNames) });
}

function Quiz({ stage, onPass, progressKey }: { stage: number; onPass: () => void; progressKey: string }) {
  const { t } = useLanguage();
  const storageKey = "reading-class-progress:" + progressKey + ":" + stage;
  const [initial] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as { queue?: Q[]; wrong?: string };
        if (Array.isArray(parsed.queue) && parsed.queue.every((q) => q && typeof q.prompt === "string" && typeof q.answer === "string" && Array.isArray(q.options))) {
          return { queue: parsed.queue, wrong: typeof parsed.wrong === "string" ? parsed.wrong : "" };
        }
      }
    } catch { /* use a fresh exercise if saved progress is unavailable */ }
    return { queue: questions(stage), wrong: "" };
  });
  const [queue, setQueue] = useState<Q[]>(initial.queue);
  const [total] = useState(() => initial.queue.length);
  const [wrong, setWrong] = useState(initial.wrong);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify({ queue, wrong })); } catch { /* storage may be unavailable */ }
  }, [storageKey, queue, wrong]);
  const q = queue[0];
  const progress = Math.min(100, Math.round(((stage + (total - queue.length) / Math.max(total, 1)) / 6) * 100));
  if (!q) return <button className={primary} onClick={() => { try { localStorage.removeItem(storageKey); } catch { /* ignore */ } onPass(); }}>{t("Save and continue", "احفظ وتابع")}</button>;
  const choose = (o: string) => {
    if (wrong) return;
    if (o === q.answer) { setQueue(queue.slice(1)); if (queue.length === 1) { try { localStorage.removeItem(storageKey); } catch { /* ignore */ } onPass(); } }
    else setWrong(o);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      <div className="shrink-0 space-y-1">
        <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-900">
          <span>{t("Registration progress", "تقدم التسجيل")}</span>
          <span>{progress}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-emerald-100" role="progressbar" aria-label={t("Registration progress", "تقدم التسجيل")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <div className="h-full rounded-full bg-emerald-700 transition-all duration-300" style={{ width: progress + "%" }} />
        </div>
      </div>
      <p className="text-sm text-gray-600">{total - queue.length} / {total} {t("questions completed in this stage", "سؤالًا أُنجز في هذه المرحلة")}</p>
      <p className="text-center text-sm font-bold text-gray-900">{q.ask}</p>
      <div dir="rtl" className={`${tile} shrink-0 py-2 text-4xl text-emerald-950`} style={ar}>{q.prompt}</div>
      <div className="grid grid-cols-2 gap-1.5">
        {q.options.map((o) => (
          <button key={o} dir="ltr" onClick={() => choose(o)}
            className={`min-h-12 rounded-xl border-2 px-2 py-1 font-bold text-sm ${wrong && o === q.answer ? "border-emerald-600 bg-emerald-50" : wrong === o ? "border-rose-600 bg-rose-50" : "border-gray-200 bg-white"}`}>{o}</button>
        ))}
      </div>
      {wrong && <button className={primary} onClick={() => { setQueue([...queue.slice(1), q]); setWrong(""); }}>{t("Try it again later", "أعده لاحقًا")}</button>}
    </div>
  );
}

const TITLES = ["Meet the 28 letters", "Name each letter", "Beginning shapes", "Middle shapes", "End shapes", "Join and split words"];

/** stage = number of exercises already passed (0-5). */
export default function LetterJourney({ stage, onPass, progressKey }: { stage: number; onPass: () => void; progressKey: string }) {
  const { t } = useLanguage();
  const practiceKey = "reading-class-practising:" + progressKey + ":" + stage;
  const [practising, setPractising] = useState(() => {
    try { return localStorage.getItem(practiceKey) === "yes" ? stage : -1; } catch { return -1; }
  });
  useEffect(() => {
    try { if (practising === stage) localStorage.setItem(practiceKey, "yes"); else localStorage.removeItem(practiceKey); } catch { /* storage may be unavailable */ }
  }, [practiceKey, practising, stage]);
  const form = useMemo(() => (stage === 2 ? FORMS.start : stage === 3 ? FORMS.middle : stage === 4 ? FORMS.end : null), [stage]);
  const studying = practising !== stage && stage !== 1 && stage !== 5;
  return (
    <section className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      <h2 className="text-base font-bold text-gray-900">{t("Step", "الخطوة")} {stage + 1} / 6: {TITLES[stage]}</h2>
      {studying && (
        <div className="shrink-0 space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
            <span>{t("Registration progress", "تقدم التسجيل")}</span><span>{Math.round((stage / 6) * 100)}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-emerald-100">
            <div className="h-full rounded-full bg-emerald-700" style={{ width: (stage / 6) * 100 + "%" }} />
          </div>
        </div>
      )}
      {studying ? (
        <>
          {form && <p className="text-sm text-gray-600">Each card shows the normal shape, then the new shape.{stage < 4 && " ا د ذ ر ز و never join to the letter after them."}</p>}
          <div dir="rtl" className="grid min-h-0 flex-1 grid-cols-4 content-start gap-1 overflow-hidden">
            {LETTERS.map(([l, n]) => (
              <div key={l} className="rounded-lg border border-emerald-900/10 bg-white px-1 py-1 text-center">
                <div className="flex items-center justify-center gap-1 text-emerald-950" style={ar}>
                  <span className={form ? "text-xl text-gray-400" : "text-3xl leading-tight"}>{l}</span>
                  {form && <span className="text-2xl leading-tight">{form(l)}</span>}
                </div>
                <div dir="ltr" className="text-[9px] font-bold leading-tight text-gray-600">{n}</div>
              </div>
            ))}
          </div>
          <button className={primary} onClick={() => (stage === 0 ? onPass() : setPractising(stage))}>
            {stage === 0 ? t("Next: I know these letters", "التالي: عرفت الحروف") : t("Start the exercise", "ابدأ التمرين")}
          </button>
        </>
      ) : <Quiz key={progressKey + ":" + stage} stage={stage} progressKey={progressKey} onPass={onPass} />}
    </section>
  );
}
