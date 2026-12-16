import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Check, ChevronRight, Loader2, Lock, RotateCcw, ScrollText, BookOpen, Sparkles, X, Mic, GraduationCap } from "lucide-react";
import { CHAPTERS, STAGES, type Bi, type JourneyDay } from "@/lib/ramadanJourney";
import { PASS_SCORE, TRACK_LABEL, itemsFor, type MemoItem, type Track } from "@/lib/ramadanMemo";
import { fetchAyahs, fetchSurahs, type SurahInfo } from "@/lib/quranCheck";
import type { RevealResult } from "./RevealText";
import StoryReader from "./StoryReader";
import { GOLD, GOLD_D, NIGHT } from "./JourneyArt";

const RevealText = lazy(() => import("./RevealText"));
type T = (en: string, ar: string) => string;
const ARABIC = "'Amiri Quran','Amiri','Noto Naskh Arabic',serif";
const STAGE_ICON = [GraduationCap, BookOpen, ScrollText, Sparkles];
const STAGE_TRACK: (Track | null)[] = [null, "quran", "hadith", "matn"];

export interface DaySheetProps {
  day: JourneyDay; done: ReadonlySet<string>; toggle: (id: string, force?: boolean) => void;
  scores: Record<string, number>; saveScore: (day: number, track: Track, score: number, mistakes: number) => void;
  memo: MemoItem[]; canEdit: boolean; streak: number; userId?: string; onClose: () => void; t: T; dir: string;
}

type Part = { n: number; text: string };

/** the text a student memorises today: the verses (fetched) or the written hadith / matn */
function useParts(items: MemoItem[], track: Track) {
  const [parts, setParts] = useState<Part[] | null>(null);
  const [label, setLabel] = useState("");
  const key = items.map((i) => i.id).join("|");
  useEffect(() => {
    let off = false;
    setParts(null);
    (async () => {
      if (track !== "quran") { if (!off) { setParts(items.map((i, k) => ({ n: k + 1, text: i.arabic }))); setLabel(""); } return; }
      const out: Part[] = []; const labels: string[] = [];
      let surahs: SurahInfo[] = [];
      try { surahs = await fetchSurahs(); } catch { /* names are optional */ }
      for (const it of items) {
        if (!it.surah) continue;
        try {
          const ay = await fetchAyahs(it.surah);
          const a = ay.filter((x) => x.n >= (it.from ?? 1) && x.n <= (it.to ?? 999));
          a.forEach((x) => out.push({ n: out.length + 1, text: x.text }));
          labels.push(`${surahs.find((s) => s.number === it.surah)?.name ?? `Surah ${it.surah}`} ${it.from}–${it.to}`);
        } catch { /* shown as empty below */ }
      }
      if (!off) { setParts(out); setLabel(labels.join(" · ")); }
    })();
    return () => { off = true; };
  }, [key, track]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { parts, label };
}

function MemoStage({ day, track, taskId, items, done, best, canEdit, toggle, saveScore, onNext, onBack, t, dir }: {
  day: number; track: Track; taskId: string; items: MemoItem[]; done: boolean; best?: number; canEdit: boolean;
  toggle: DaySheetProps["toggle"]; saveScore: DaySheetProps["saveScore"]; onNext: () => void; onBack: () => void; t: T; dir: string;
}) {
  const { parts, label } = useParts(items, track);
  const [phase, setPhase] = useState<"learn" | "reveal" | "result">("learn");
  const [res, setRes] = useState<RevealResult | null>(null);
  const L = TRACK_LABEL[track];
  const empty = items.length === 0;

  // nothing assigned for this track today → the stage passes by itself
  useEffect(() => { if (empty && canEdit && !done) toggle(taskId, true); }, [empty, canEdit, done, taskId, toggle]);

  const finish = (r: RevealResult) => {
    setRes(r); setPhase("result");
    saveScore(day, track, r.score, r.mistakes);
    if (r.score >= PASS_SCORE && canEdit) toggle(taskId, true);
  };
  const passed = res ? res.score >= PASS_SCORE : done;

  return (
    <div>
      <div className="flex items-center gap-2">
        <button onClick={onBack} className="rounded-full px-3 py-1.5 text-xs font-bold" style={{ background: "rgba(255,255,255,.1)" }}>← {t("Stages", "المراحل")}</button>
        <h3 className="text-lg font-black" style={{ color: GOLD }}>{t(L.en, L.ar)} {t("memorisation", "حفظ")}</h3>
      </div>

      {empty ? (
        <div className="mt-6 rounded-2xl p-5 text-center" style={{ background: "rgba(255,255,255,.07)" }}>
          <Check size={30} color={GOLD} className="mx-auto" />
          <p className="mt-2 text-sm font-bold">{t(`No ${L.en.toLowerCase()} assigned for today — this stage is complete.`, `لا يوجد ${L.ar} لهذا اليوم — اكتملت هذه المرحلة.`)}</p>
          <button onClick={onNext} className="mt-4 w-full rounded-xl py-3 text-sm font-black" style={{ background: GOLD, color: "#422006" }}>{t("Continue", "متابعة")}</button>
        </div>
      ) : phase === "learn" ? (
        <>
          {parts === null ? <Loader2 className="mx-auto mt-10 animate-spin" color={GOLD} /> : (
            <div className="mt-3 space-y-3">
              {label && <p className="text-xs font-bold" style={{ color: "#a7f3d0" }}>{label}</p>}
              {track === "quran" ? (
                <p dir="rtl" className="rounded-2xl p-4" style={{ background: "rgba(255,255,255,.07)", fontFamily: ARABIC, fontSize: 28, lineHeight: 2.2, color: "#fff" }}>
                  {parts.map((p) => <span key={p.n}>{p.text} </span>)}
                </p>
              ) : items.map((it) => (
                <div key={it.id} className="rounded-2xl p-4" style={{ background: "rgba(255,255,255,.07)" }}>
                  {(it.title || it.titleAr) && <p className="mb-1 text-sm font-black" style={{ color: GOLD }}>{t(it.title || it.titleAr, it.titleAr || it.title)}</p>}
                  <p dir="rtl" style={{ fontFamily: ARABIC, fontSize: 26, lineHeight: 2.2, color: "#fff" }}>{it.arabic}</p>
                  {(it.meaning || it.meaningAr) && <p className="mt-2 text-[13px] leading-relaxed" style={{ color: "rgba(255,255,255,.82)" }}>{t(it.meaning || it.meaningAr, it.meaningAr || it.meaning)}</p>}
                  {it.source && <p className="mt-1 text-[11px]" style={{ color: "rgba(255,255,255,.55)" }}>{it.source}</p>}
                </div>
              ))}
              <p className="text-xs" style={{ color: "rgba(255,255,255,.7)" }}>{t(`Read it aloud until you know it by heart. Then recite it from memory — you need ${PASS_SCORE}% to pass.`, `اقرأه بصوت عالٍ حتى تحفظه، ثم سمّعه من حفظك — تحتاج ${PASS_SCORE}% للنجاح.`)}</p>
              {best !== undefined && <p className="text-xs font-bold" style={{ color: GOLD }}>{t(`Your best today: ${best}%`, `أفضل نتيجة لك: ${best}%`)}</p>}
              <button onClick={() => setPhase("reveal")} disabled={!parts.length} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-black disabled:opacity-50" style={{ background: `linear-gradient(90deg,${GOLD},#f59e0b)`, color: "#422006" }}>
                <Mic size={18} /> {t("Test me — Read & Reveal", "اختبرني — اقرأ وستظهر")}
              </button>
            </div>
          )}
        </>
      ) : phase === "result" && res ? (
        <div className="mt-6 text-center">
          <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full text-3xl font-black" style={{ background: passed ? GOLD : "rgba(255,255,255,.12)", color: passed ? GOLD_D : "#fff" }}>{res.score}%</div>
          <p className="mt-3 text-lg font-black">{passed ? t("Passed — well done!", "نجحت — أحسنت!") : t(`Not yet — you need ${PASS_SCORE}%`, `ليس بعد — تحتاج ${PASS_SCORE}%`)}</p>
          <p className="mt-1 text-xs" style={{ color: "rgba(255,255,255,.7)" }}>{t(`${res.checked} of ${res.total} words · ${res.mistakes} mistakes · ${res.score} points added to today`, `${res.checked} من ${res.total} كلمة · ${res.mistakes} أخطاء · أُضيفت ${res.score} نقطة`)}</p>
          <div className="mt-5 flex gap-2">
            <button onClick={() => setPhase("learn")} className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-black" style={{ background: "rgba(255,255,255,.12)" }}><RotateCcw size={16} />{t("Try again", "حاول مرة أخرى")}</button>
            {passed && <button onClick={onNext} className="flex flex-1 items-center justify-center gap-1 rounded-2xl py-3 text-sm font-black" style={{ background: GOLD, color: "#422006" }}>{t("Continue", "متابعة")}<ChevronRight size={17} style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} /></button>}
          </div>
        </div>
      ) : null}

      {phase === "reveal" && parts && (
        <Suspense fallback={null}>
          <RevealText parts={parts} title={`${t(L.en, L.ar)} · ${t("Day", "اليوم")} ${day}`} onFinish={finish} onClose={() => setPhase("learn")} />
        </Suspense>
      )}
    </div>
  );
}

export default function JourneyDaySheet(p: DaySheetProps) {
  const { day, done, toggle, scores, saveScore, memo, canEdit, streak, userId, onClose, t, dir } = p;
  const taskDone = (k: number) => done.has(day.tasks[k].id);
  const firstOpen = day.tasks.findIndex((x) => !done.has(x.id));
  const [stage, setStage] = useState<number | null>(null);
  const chapter = CHAPTERS[day.chapter];
  const total = day.tasks.reduce((a, x) => a + x.xp, 0);
  const itemsByStage = useMemo(() => STAGE_TRACK.map((tr) => (tr ? itemsFor(memo, day.day, tr) : [])), [memo, day.day]);

  useEffect(() => {
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  if (stage === 0) {
    return <StoryReader day={day} done={done} toggle={toggle} onClose={() => setStage(null)} canEdit={canEdit} streak={streak} userId={userId} t={t} dir={dir}
      onStoryDone={() => setStage(1)} />;
  }
  const open = (k: number) => {
    if (k > 0 && !taskDone(k - 1)) return;
    setStage(k);
  };
  const next = (k: number) => setStage(k < 3 ? k + 1 : null);

  return (
    <motion.div dir={dir} role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col overflow-y-auto"
      style={{ background: `linear-gradient(180deg,#0e2a4d,${NIGHT})`, color: "#fff" }}
      initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }}>
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <button onClick={onClose} aria-label={t("Close", "إغلاق")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.1)" }}><X size={19} /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold" style={{ color: "#a7f3d0" }}>{t(chapter.name.en, chapter.name.ar)} · {t(`Day ${day.day}`, `اليوم ${day.day}`)}</p>
            <h2 className="truncate text-lg font-black leading-tight" style={{ color: GOLD }}>{t(day.title.en, day.title.ar)}</h2>
          </div>
        </div>

        {stage === null ? (
          <div className="mt-5 space-y-2.5">
            <p className="text-xs" style={{ color: "rgba(255,255,255,.7)" }}>{t("Finish each stage to open the next. Total", "أنهِ كل مرحلة لتفتح التي بعدها. المجموع")} {total} XP</p>
            {day.tasks.map((task, k) => {
              const isDone = taskDone(k), locked = k > 0 && !taskDone(k - 1), Icon = STAGE_ICON[k];
              const tr = STAGE_TRACK[k], sc = tr ? scores[`${day.day}-${tr}`] : undefined;
              const label: Bi = { en: STAGES[k].en, ar: STAGES[k].ar };
              return (
                <button key={task.id} onClick={() => open(k)} disabled={locked || !canEdit && !isDone} className="flex w-full items-center gap-3 rounded-2xl p-3.5 text-start"
                  style={{ background: isDone ? "rgba(16,185,129,.2)" : "rgba(255,255,255,.07)", border: `1.5px solid ${isDone ? "#10b981" : k === firstOpen ? GOLD : "rgba(255,255,255,.12)"}`, opacity: locked ? 0.5 : 1 }}>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ background: isDone ? "#10b981" : "rgba(255,255,255,.12)" }}>
                    {isDone ? <Check size={22} strokeWidth={3.2} /> : locked ? <Lock size={17} /> : <Icon size={20} color={GOLD} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-bold" style={{ color: "rgba(255,255,255,.6)" }}>{t(`Stage ${k + 1}`, `المرحلة ${k + 1}`)}</span>
                    <span className="block text-[15px] font-black">{t(label.en, label.ar)}</span>
                  </span>
                  <span className="text-end text-[11px] font-bold" style={{ color: GOLD }}>{sc !== undefined ? `${sc}%` : `+${task.xp} XP`}</span>
                </button>
              );
            })}
            {firstOpen === -1 && <p className="rounded-2xl p-4 text-center text-sm font-black" style={{ background: GOLD, color: "#422006" }}>{t("Day complete — the next day is open.", "اكتمل اليوم — فُتح اليوم التالي.")}</p>}
          </div>
        ) : (
          <div className="mt-5">
            <MemoStage key={stage} day={day.day} track={STAGE_TRACK[stage] as Track} taskId={day.tasks[stage].id} items={itemsByStage[stage]}
              done={taskDone(stage)} best={scores[`${day.day}-${STAGE_TRACK[stage]}`]} canEdit={canEdit} toggle={toggle} saveScore={saveScore}
              onNext={() => next(stage)} onBack={() => setStage(null)} t={t} dir={dir} />
          </div>
        )}
      </div>
    </motion.div>
  );
}
