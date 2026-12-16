import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { BookOpen, Check, Flag, GraduationCap, Mic, RotateCcw, ScrollText, Sparkles, X } from "lucide-react";
import { CHAPTERS, STAGES, type JourneyDay } from "@/lib/ramadanJourney";
import { PASS_SCORE, TRACK_LABEL, itemsFor, type MemoItem, type Track } from "@/lib/ramadanMemo";
import { fetchSurahs, type SurahInfo } from "@/lib/quranCheck";
import type { RevealResult } from "./RevealText";
import type { AyahRange } from "@/pages/student/HifdhDailyRevisionPage";
import StoryReader from "./StoryReader";

const RevealText = lazy(() => import("./RevealText"));
const ProgramHifdhSession = lazy(() => import("@/pages/student/HifdhDailyRevisionPage").then((m) => ({ default: m.ProgramHifdhSession })));
const QURAN_PASS = 80;
const toRanges = (items: MemoItem[]): AyahRange[] => items.filter((i) => i.surah).map((i) => ({ surah: i.surah as number, from: i.from ?? 1, to: i.to ?? i.from ?? 1 }));
type T = (en: string, ar: string) => string;

/* cream paper, deep green ink, a thread of gold — same as the main road */
const PAPER = "#f6f1e3", INK = "#12372a", MUTED = "#8b8470", LINE = "#cfc3a3", GOLDW = "#e9a93b", GREENX = "#14452f";
const SERIF = "'Playfair Display','Fraunces',Georgia,'Times New Roman',serif";
const ARABIC = "'Amiri Quran','Amiri','Noto Naskh Arabic',serif";
const STAGE_ICON = [GraduationCap, BookOpen, ScrollText, Sparkles];
const STAGE_TRACK: (Track | null)[] = [null, "quran", "hadith", "matn"];

export interface DaySheetProps {
  day: JourneyDay; done: ReadonlySet<string>; toggle: (id: string, force?: boolean) => void;
  scores: Record<string, number>; saveScore: (day: number, track: Track, score: number, mistakes: number) => void;
  memo: MemoItem[]; canEdit: boolean; streak: number; userId?: string; onClose: () => void; t: T; dir: string;
}
type Part = { n: number; text: string };

/** the text a student memorises today: verses (fetched, with their printed pages) or the written hadith / matn */
function useParts(items: MemoItem[], track: Track) {
  const [label, setLabel] = useState("");
  const key = items.map((i) => i.id).join("|");
  const parts: Part[] = useMemo(() => items.map((i, k) => ({ n: k + 1, text: i.arabic })), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (track !== "quran") { setLabel(""); return; }
    let off = false;
    (async () => {
      let surahs: SurahInfo[] = [];
      try { surahs = await fetchSurahs(); } catch { /* names are optional */ }
      if (!off) setLabel(toRanges(items).map((r) => `${surahs.find((s) => s.number === r.surah)?.name ?? `Surah ${r.surah}`} ${r.from}–${r.to}`).join(" · "));
    })();
    return () => { off = true; };
  }, [key, track]); // eslint-disable-line react-hooks/exhaustive-deps
  return { parts, label };
}

const card = { background: "#fff", border: `1.5px solid ${LINE}`, borderRadius: 20 } as const;

function MemoStage({ day, track, taskId, items, previous, done, best, canEdit, toggle, saveScore, userId, onBack, t }: {
  day: number; track: Track; taskId: string; items: MemoItem[]; previous: AyahRange[]; done: boolean; best?: number; canEdit: boolean;
  toggle: DaySheetProps["toggle"]; saveScore: DaySheetProps["saveScore"]; onBack: () => void; t: T; userId?: string;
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
    saveScore(day, track, r.score, r.mistakes); if (r.score >= PASS_SCORE && canEdit) toggle(taskId, true);
  };
  const passed = res ? res.score >= PASS_SCORE : done;
  const title = `${t(L.en, L.ar)} · ${t("Day", "اليوم")} ${day}`;

  return (
    <div>
      <div className="flex items-center gap-2">
        <button onClick={onBack} className="rounded-full px-3 py-1.5 text-xs font-bold" style={{ background: "#fff", border: `1px solid ${LINE}`, color: INK }}>← {t("Road", "الطريق")}</button>
        <h3 className="text-lg font-bold" style={{ fontFamily: SERIF, color: INK }}>{t(L.en, L.ar)} {t("memorisation", "حفظ")}</h3>
      </div>

      {empty ? (
        <div className="mt-6 p-5 text-center" style={card}>
          <Check size={30} color={GREENX} className="mx-auto" />
          <p className="mt-2 text-sm font-bold" style={{ color: INK }}>{t(`No ${L.en.toLowerCase()} assigned for today — this stage is complete.`, `لا يوجد ${L.ar} لهذا اليوم — اكتملت هذه المرحلة.`)}</p>
          <button onClick={onBack} className="mt-4 w-full rounded-xl py-3 text-sm font-black" style={{ background: GREENX, color: "#fff" }}>{t("Back to the road", "العودة إلى الطريق")}</button>
        </div>
      ) : phase === "learn" ? (
        (
          <div className="mt-3 space-y-3">
            {label && <p className="text-xs font-bold" style={{ color: MUTED }}>{label}</p>}
            {track === "quran" ? null : items.map((it) => (
              <div key={it.id} className="p-4" style={card}>
                {(it.title || it.titleAr) && <p className="mb-1 text-sm font-black" style={{ color: "#a9731a" }}>{t(it.title || it.titleAr, it.titleAr || it.title)}</p>}
                <p dir="rtl" style={{ fontFamily: ARABIC, fontSize: 26, lineHeight: 2.2, color: INK }}>{it.arabic}</p>
                {(it.meaning || it.meaningAr) && <p className="mt-2 text-[13px] leading-relaxed" style={{ color: "#4b5563" }}>{t(it.meaning || it.meaningAr, it.meaningAr || it.meaning)}</p>}
                {it.source && <p className="mt-1 text-[11px]" style={{ color: MUTED }}>{it.source}</p>}
              </div>
            ))}
            <p className="text-xs" style={{ color: MUTED }}>{track === "quran" ? t(`Memorise on the Mushaf page with audio, then recite and take the test. You need ${QURAN_PASS}% to complete.`, `احفظ من صفحة المصحف مع الاستماع، ثم سمّع واختبر. تحتاج ${QURAN_PASS}% للإكمال.`) : t(`Read it aloud until you know it by heart. Then recite it from memory — you need ${PASS_SCORE}% to pass.`, `اقرأه بصوت عالٍ حتى تحفظه، ثم سمّعه من حفظك — تحتاج ${PASS_SCORE}% للنجاح.`)}</p>
            {best !== undefined && <p className="text-xs font-bold" style={{ color: "#a9731a" }}>{t(`Your best: ${best}%`, `أفضل نتيجة لك: ${best}%`)}</p>}
            <button onClick={() => setPhase("reveal")} disabled={!parts.length || (track === "quran" && !userId)} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-black disabled:opacity-50" style={{ background: GREENX, color: "#fff" }}>
              <Mic size={18} color={GOLDW} /> {track === "quran" ? t("Start memorisation", "ابدأ الحفظ") : t("Test me — Read & Reveal", "اختبرني — اقرأ وستظهر")}
            </button>
          </div>
        )
      ) : phase === "result" && res ? (
        <div className="mt-6 text-center">
          <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full text-3xl font-bold" style={{ background: passed ? GREENX : "#fff", color: passed ? GOLDW : INK, border: `3px solid ${passed ? GREENX : LINE}`, fontFamily: SERIF }}>{res.score}%</div>
          <p className="mt-3 text-lg font-bold" style={{ fontFamily: SERIF, color: INK }}>{passed ? t("Passed — well done!", "نجحت — أحسنت!") : t(`Not yet — you need ${PASS_SCORE}%`, `ليس بعد — تحتاج ${PASS_SCORE}%`)}</p>
          <p className="mt-1 text-xs" style={{ color: MUTED }}>{t(`${res.checked} of ${res.total} words · ${res.mistakes} mistakes · ${res.score} points`, `${res.checked} من ${res.total} كلمة · ${res.mistakes} أخطاء · ${res.score} نقطة`)}</p>
          <div className="mt-5 flex gap-2">
            <button onClick={() => setPhase("learn")} className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-black" style={{ background: "#fff", border: `1.5px solid ${LINE}`, color: INK }}><RotateCcw size={16} />{t("Try again", "حاول مرة أخرى")}</button>
            <button onClick={onBack} className="flex flex-1 items-center justify-center rounded-2xl py-3 text-sm font-black" style={{ background: GREENX, color: "#fff" }}>{t("Back to the road", "العودة إلى الطريق")}</button>
          </div>
        </div>
      ) : null}

      {phase === "reveal" && track === "quran" && userId && (
        <Suspense fallback={null}>
          <ProgramHifdhSession userId={userId} onClose={() => setPhase("learn")} program={{
            key: `ramadan-d${day}`, label: `${title} · ${label}`, passMark: QURAN_PASS, ranges: toRanges(items), previous,
            onComplete: (score, mistakes) => { saveScore(day, track, score, mistakes); if (score >= QURAN_PASS && canEdit) toggle(taskId, true); },
          }} />
        </Suspense>
      )}
      {phase === "reveal" && track !== "quran" && parts && (
        <Suspense fallback={null}>
          <RevealText parts={parts} title={title} onFinish={finish} onClose={() => setPhase("learn")} />
        </Suspense>
      )}
    </div>
  );
}

/* ── the mini road: the day's four stages, bottom → top, in any order; all four make the day complete ── */
const MW = 320, MSTEP = 98, MPAD = 62, MAMP = 70, MNODE = 56;
const mx = (k: number) => MW / 2 + (k % 2 === 0 ? -MAMP : MAMP);
const MH = MPAD * 2 + 4 * MSTEP;               // 4 stages + the flag at the top
const my = (k: number) => MH - MPAD - k * MSTEP;   // k = 0…3 stages, 4 = flag
const mseg = (k: number) => { const x1 = k === 4 ? MW / 2 : mx(k), y1 = my(k), x2 = k + 1 === 4 ? MW / 2 : mx(k + 1), y2 = my(k + 1), m = (y2 - y1) * 0.5; return `M ${x1} ${y1} C ${x1} ${y1 + m}, ${x2} ${y2 - m}, ${x2} ${y2}`; };

export default function JourneyDaySheet(p: DaySheetProps) {
  const { day, done, toggle, scores, saveScore, memo, canEdit, streak, userId, onClose, t, dir } = p;
  const taskDone = (k: number) => done.has(day.tasks[k].id);
  const allDone = day.tasks.every((x) => done.has(x.id));
  const [stage, setStage] = useState<number | null>(null);
  const chapter = CHAPTERS[day.chapter];
  const total = day.tasks.reduce((a, x) => a + x.xp, 0);
  const itemsByStage = useMemo(() => STAGE_TRACK.map((tr) => (tr ? itemsFor(memo, day.day, tr) : [])), [memo, day.day]);

  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);

  if (stage === 0) {
    return <StoryReader day={day} done={done} toggle={toggle} onClose={() => setStage(null)} canEdit={canEdit} streak={streak} userId={userId} t={t} dir={dir}
      onStoryDone={() => setStage(null)} />;
  }

  return (
    <motion.div dir={dir} role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col overflow-y-auto"
      style={{ background: PAPER, color: INK }} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }}>
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <button onClick={onClose} aria-label={t("Close", "إغلاق")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: "#fff", border: `1px solid ${LINE}` }}><X size={19} /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold" style={{ color: "#a9731a" }}>{t(chapter.name.en, chapter.name.ar)} · {t(`Day ${day.day}`, `اليوم ${day.day}`)}</p>
            <h2 className="truncate text-xl font-bold leading-tight" style={{ fontFamily: SERIF }}>{t(day.title.en, day.title.ar)}</h2>
          </div>
        </div>

        {stage === null ? (
          <>
            <p className="mt-4 text-xs" style={{ color: MUTED }}>{t(`Do the four stages in any order. When all four are done the day is complete; the next day opens on its own date. ${total} XP in all.`, `أنجز المراحل الأربع بأي ترتيب. عند اكتمالها يكتمل اليوم ويُفتح اليوم التالي في موعده. المجموع ${total} نقطة خبرة.`)}</p>
            <div dir="ltr" className="relative mx-auto mt-2" style={{ width: "100%", maxWidth: MW, aspectRatio: `${MW} / ${MH}` }}>
              <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${MW} ${MH}`} preserveAspectRatio="none" aria-hidden>
                {[0, 1, 2, 3].map((k) => <path key={`b${k}`} d={mseg(k)} fill="none" stroke={LINE} strokeWidth="4.5" strokeLinecap="round" strokeDasharray="0.5 11" />)}
                {[0, 1, 2, 3].map((k) => <motion.path key={`g${k}`} d={mseg(k)} fill="none" stroke={GOLDW} strokeWidth="5.5" strokeLinecap="round" initial={false}
                  animate={{ pathLength: taskDone(k) && (k === 3 ? allDone : taskDone(k)) ? 1 : 0, opacity: taskDone(k) ? 1 : 0 }} transition={{ duration: 0.8 }} />)}
              </svg>
              {day.tasks.map((task, k) => {
                const isDone = taskDone(k), Icon = STAGE_ICON[k], tr = STAGE_TRACK[k], sc = tr ? scores[`${day.day}-${tr}`] : undefined;
                const left = mx(k) < MW / 2, firstTodo = !isDone && day.tasks.findIndex((x) => !done.has(x.id)) === k;
                return (
                  <div key={task.id} className="absolute z-[2]" style={{ left: `${(mx(k) / MW) * 100}%`, top: `${(my(k) / MH) * 100}%`, transform: "translate(-50%,-50%)", width: MNODE, height: MNODE }}>
                    <motion.button onClick={() => (canEdit || isDone) && setStage(k)} whileTap={{ scale: 0.92 }} aria-label={STAGES[k].en}
                      className="relative flex h-full w-full items-center justify-center rounded-full"
                      style={{ background: isDone ? GREENX : "#fff", color: isDone ? GOLDW : INK, border: `2.5px solid ${isDone ? "#0e3322" : firstTodo ? GOLDW : LINE}`, boxShadow: firstTodo ? "0 0 0 6px rgba(233,169,59,.25)" : "0 2px 8px rgba(18,55,42,.1)" }}>
                      {isDone ? <Check size={26} strokeWidth={3.4} /> : <Icon size={23} />}
                    </motion.button>
                    <div className="pointer-events-none absolute top-1/2 w-[112px] -translate-y-1/2" style={{ [left ? "right" : "left"]: "calc(100% + 10px)", textAlign: left ? "right" : "left" } as any}>
                      <p className="text-[10.5px] font-bold" style={{ color: MUTED }}>{t(`Stage ${k + 1}`, `المرحلة ${k + 1}`)}</p>
                      <p className="text-[14px] font-bold leading-tight" style={{ fontFamily: SERIF }}>{t(STAGES[k].en, STAGES[k].ar)}</p>
                      <p className="text-[11px] font-extrabold" style={{ color: "#a9731a" }}>{sc !== undefined ? `${sc}%` : `+${task.xp} XP`}</p>
                    </div>
                  </div>
                );
              })}
              {/* the flag at the top of the mini road: the day is complete */}
              <div className="absolute z-[2] text-center" style={{ left: "50%", top: `${(my(4) / MH) * 100}%`, transform: "translate(-50%,-50%)" }}>
                <span className="mx-auto flex items-center justify-center rounded-full" style={{ width: MNODE, height: MNODE, background: allDone ? `radial-gradient(circle at 35% 30%,#ffe9a8,${GOLDW})` : "#fff", border: `2.5px solid ${allDone ? "#fff" : LINE}`, boxShadow: allDone ? "0 0 22px rgba(233,169,59,.7)" : undefined }}>
                  <Flag size={24} color={allDone ? "#7c4a12" : INK} fill={allDone ? "#7c4a12" : "none"} />
                </span>
                <span className="mt-1 block text-[12px] font-bold" style={{ fontFamily: SERIF }}>{allDone ? t("Day complete!", "اكتمل اليوم!") : t(`Finish all 4 stages`, `أنجز المراحل الأربع`)}</span>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-4">
            <MemoStage key={stage} day={day.day} track={STAGE_TRACK[stage] as Track} taskId={day.tasks[stage].id} items={itemsByStage[stage]}
              previous={Array.from({ length: Math.min(5, day.day - 1) }, (_, i) => toRanges(itemsFor(memo, day.day - 1 - i, "quran"))).flat()}
              done={taskDone(stage)} best={scores[`${day.day}-${STAGE_TRACK[stage]}`]} canEdit={canEdit} toggle={toggle} saveScore={saveScore}
              userId={userId} onBack={() => setStage(null)} t={t} />
          </div>
        )}
      </div>
    </motion.div>
  );
}
