import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, BookOpen, Brain, Check, Flag, GraduationCap, Headphones, Mic, RotateCcw, ScrollText, Sparkles, Target, X } from "lucide-react";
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

type Ref = { name: string; from: number; to: number };
/** the text a student memorises today: verses (fetched, with their printed pages) or the written hadith / matn */
function useParts(items: MemoItem[], track: Track) {
  const [names, setNames] = useState<Record<number, string>>({});
  const key = items.map((i) => i.id).join("|");
  const parts: Part[] = useMemo(() => items.map((i, k) => ({ n: k + 1, text: i.arabic })), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (track !== "quran") { setNames({}); return; }
    let off = false;
    (async () => {
      let surahs: SurahInfo[] = [];
      try { surahs = await fetchSurahs(); } catch { /* names are optional */ }
      if (!off) setNames(Object.fromEntries(surahs.map((s) => [s.number, s.name])));
    })();
    return () => { off = true; };
  }, [key, track]); // eslint-disable-line react-hooks/exhaustive-deps
  const refs: Ref[] = track === "quran" ? toRanges(items).map((r) => ({ name: names[r.surah] ?? `Surah ${r.surah}`, from: r.from, to: r.to })) : [];
  const label = refs.map((r) => `${r.name} ${r.from}–${r.to}`).join(" · ");
  return { parts, label, refs };
}

const card = { background: "#fff", border: `1.5px solid ${LINE}`, borderRadius: 20 } as const;

/** progress ring — shows the student's best score against the pass mark */
function Ring({ value, pass, size = 76 }: { value?: number; pass: number; size?: number }) {
  const r = (size - 10) / 2, c = 2 * Math.PI * r, pct = Math.max(0, Math.min(100, value ?? 0));
  const ok = value !== undefined && value >= pass;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} dir="ltr">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="6" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={ok ? GOLDW : "#86d8ae"} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[17px] font-black leading-none text-white" style={{ fontFamily: SERIF }}>{value === undefined ? "—" : `${value}%`}</span>
        <span className="mt-1 text-[9px] font-bold uppercase tracking-wider" style={{ color: "rgba(255,255,255,.65)" }}>best</span>
      </div>
    </div>
  );
}

type StepDef = { icon: typeof BookOpen; en: string; ar: string; subEn: string; subAr: string };
function HowItWorks({ steps, t }: { steps: StepDef[]; t: T }) {
  return (
    <section style={card} className="p-4">
      <p className="text-[11px] font-extrabold uppercase tracking-[.14em]" style={{ color: MUTED }}>{t("How it works", "كيف تعمل")}</p>
      <ol className="mt-3 space-y-3.5">
        {steps.map((st, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: "#e8f1ea", color: GREENX }}><st.icon size={18} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-extrabold leading-tight" style={{ color: INK }}>{i + 1}. {t(st.en, st.ar)}</span>
              <span className="mt-0.5 block text-[12.5px] leading-snug" style={{ color: MUTED }}>{t(st.subEn, st.subAr)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function MemoStage({ dir, day, track, taskId, items, previous, done, best, canEdit, toggle, saveScore, userId, onBack, t }: {
  dir: string; day: number; track: Track; taskId: string; items: MemoItem[]; previous: AyahRange[]; done: boolean; best?: number; canEdit: boolean;
  toggle: DaySheetProps["toggle"]; saveScore: DaySheetProps["saveScore"]; onBack: () => void; t: T; userId?: string;
}) {
  const { parts, label, refs } = useParts(items, track);
  const [phase, setPhase] = useState<"learn" | "reveal" | "result">("learn");
  const [res, setRes] = useState<RevealResult | null>(null);
  const L = TRACK_LABEL[track];
  const empty = items.length === 0;
  const isQuran = track === "quran";
  const pass = isQuran ? QURAN_PASS : PASS_SCORE;
  const stageNo = STAGE_TRACK.indexOf(track) + 1;
  const StageIcon = STAGE_ICON[STAGE_TRACK.indexOf(track)] ?? BookOpen;

  // nothing assigned for this track today → the stage passes by itself
  useEffect(() => { if (empty && canEdit && !done) toggle(taskId, true); }, [empty, canEdit, done, taskId, toggle]);

  const finish = (r: RevealResult) => {
    setRes(r); setPhase("result");
    saveScore(day, track, r.score, r.mistakes); if (r.score >= PASS_SCORE && canEdit) toggle(taskId, true);
  };
  const passed = res ? res.score >= PASS_SCORE : done;
  const title = `${t(L.en, L.ar)} · ${t("Day", "اليوم")} ${day}`;

  const steps: StepDef[] = isQuran ? [
    { icon: Headphones, en: "Listen & read", ar: "استمع واقرأ", subEn: "Follow the Mushaf page with the reciter's audio.", subAr: "تابع صفحة المصحف مع صوت القارئ." },
    { icon: Brain, en: "Memorise ayah by ayah", ar: "احفظ آية آية", subEn: "Repeat each ayah until it stays with you.", subAr: "كرّر كل آية حتى تثبت." },
    { icon: Target, en: "Recite & take the test", ar: "سمّع واختبر", subEn: `Score ${QURAN_PASS}% or more to complete the stage.`, subAr: `احصل على ${QURAN_PASS}% أو أكثر لإكمال المرحلة.` },
  ] : [
    { icon: BookOpen, en: "Read it aloud", ar: "اقرأه بصوت عالٍ", subEn: "Say it slowly, again and again, until you know it.", subAr: "كرّره ببطء حتى تحفظه." },
    { icon: Target, en: "Recite from memory", ar: "سمّعه من حفظك", subEn: `Words appear as you say them — you need ${PASS_SCORE}% to pass.`, subAr: `تظهر الكلمات وأنت تنطقها — تحتاج ${PASS_SCORE}% للنجاح.` },
  ];

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center justify-between gap-2">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold" style={{ background: "#fff", border: `1px solid ${LINE}`, color: INK }}>
          <ArrowLeft size={14} style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} /> {t("Road", "الطريق")}
        </button>
        <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold" style={{ background: "#efe6cb", color: "#7c4a12" }}>
          <StageIcon size={13} /> {t(`Stage ${stageNo}`, `المرحلة ${stageNo}`)}
        </span>
      </div>
      <h3 className="mt-3 text-[26px] font-bold leading-tight" style={{ fontFamily: SERIF, color: INK }}>{t(L.en, L.ar)} {t("memorisation", "حفظ")}</h3>

      {empty ? (
        <div className="mt-6 p-6 text-center" style={card}>
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full" style={{ background: "#e8f1ea" }}><Check size={28} color={GREENX} strokeWidth={3} /></span>
          <p className="mt-3 text-sm font-bold leading-relaxed" style={{ color: INK }}>{t(`No ${L.en.toLowerCase()} assigned for today — this stage is complete.`, `لا يوجد ${L.ar} لهذا اليوم — اكتملت هذه المرحلة.`)}</p>
          <button onClick={onBack} className="mt-5 w-full rounded-2xl py-3.5 text-sm font-black" style={{ background: GREENX, color: "#fff" }}>{t("Back to the road", "العودة إلى الطريق")}</button>
        </div>
      ) : phase === "learn" ? (
        <>
          <div className="mt-4 flex-1 space-y-4">
            {/* today's portion */}
            <section className="relative overflow-hidden rounded-3xl p-5 text-white" style={{ background: "linear-gradient(155deg,#0b3524 0%,#14532d 65%,#1b6b46 100%)", boxShadow: "0 12px 30px rgba(18,55,42,.28)" }}>
              <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full" style={{ border: "26px solid rgba(233,169,59,.10)" }} />
              <span aria-hidden className="pointer-events-none absolute -bottom-14 -left-8 h-36 w-36 rounded-full" style={{ border: "20px solid rgba(255,255,255,.05)" }} />
              <div className="relative flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-extrabold uppercase tracking-[.14em]" style={{ color: "#f3d58a" }}>{t("Today's portion", "وِرد اليوم")}</p>
                  {isQuran ? (
                    <div className="mt-2 space-y-2.5">
                      {(refs.length ? refs : [{ name: "…", from: 1, to: 1 }]).map((r, i) => (
                        <div key={i}>
                          <p dir="rtl" lang="ar" className="truncate" style={{ fontFamily: ARABIC, fontSize: 30, lineHeight: 1.55 }}>{r.name}</p>
                          <span className="mt-1 inline-flex items-center rounded-full px-2.5 py-1 text-[11.5px] font-bold" style={{ background: "rgba(255,255,255,.14)" }}>
                            {t("Ayah", "الآيات")} <bdi className="ms-1">{r.from}–{r.to}</bdi>
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-[24px] font-bold leading-tight" style={{ fontFamily: SERIF }}>
                      {items.length} {items.length === 1 ? t("text to memorise", "نص للحفظ") : t("texts to memorise", "نصوص للحفظ")}
                    </p>
                  )}
                </div>
                <Ring value={best} pass={pass} />
              </div>
              <div className="relative mt-4 flex flex-wrap items-center gap-2 text-[11.5px] font-bold">
                <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1" style={{ background: "rgba(0,0,0,.22)" }}><Target size={12} color={GOLDW} /> {t(`Pass mark ${pass}%`, `نسبة النجاح ${pass}%`)}</span>
                {(done || passed) && <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1" style={{ background: GOLDW, color: "#4a2c05" }}><Check size={12} strokeWidth={3.4} /> {t("Completed", "مكتمل")}</span>}
              </div>
            </section>

            {/* hadith / matn text, shown for reading before the test */}
            {!isQuran && items.map((it, k) => (
              <article key={it.id} className="p-4" style={card}>
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-black" style={{ background: "#efe6cb", color: "#7c4a12" }}>{k + 1}</span>
                  {(it.title || it.titleAr) && <p className="min-w-0 flex-1 truncate text-sm font-black" style={{ color: "#a9731a" }}>{t(it.title || it.titleAr, it.titleAr || it.title)}</p>}
                </div>
                <p dir="rtl" lang="ar" className="mt-2 text-center" style={{ fontFamily: ARABIC, fontSize: 27, lineHeight: 2.2, color: INK }}>{it.arabic}</p>
                {(it.meaning || it.meaningAr) && <p className="mt-2 border-t pt-3 text-[13px] leading-relaxed" style={{ color: "#4b5563", borderColor: "#efe6cb" }}>{t(it.meaning || it.meaningAr, it.meaningAr || it.meaning)}</p>}
                {it.source && <p className="mt-2 text-[11px] font-semibold" style={{ color: MUTED }}>{it.source}</p>}
              </article>
            ))}

            <HowItWorks steps={steps} t={t} />
          </div>

          <div className="sticky bottom-0 -mx-4 mt-5 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6" style={{ background: `linear-gradient(to top,${PAPER} 68%,rgba(246,241,227,0))` }}>
            <button onClick={() => setPhase("reveal")} disabled={!parts.length || (isQuran && !userId)} className="flex w-full items-center justify-center gap-2.5 rounded-2xl py-4 text-base font-black disabled:opacity-50" style={{ background: GREENX, color: "#fff", boxShadow: "0 8px 22px rgba(20,69,47,.35)" }}>
              <Mic size={19} color={GOLDW} /> {isQuran ? t("Start memorisation", "ابدأ الحفظ") : t("Test me — Read & Reveal", "اختبرني — اقرأ وستظهر")}
            </button>
          </div>
        </>
      ) : phase === "result" && res ? (
        <div className="mt-6 pb-10 text-center">
          <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-full text-4xl font-bold" style={{ background: passed ? GREENX : "#fff", color: passed ? GOLDW : INK, border: `4px solid ${passed ? GREENX : LINE}`, fontFamily: SERIF, boxShadow: passed ? "0 10px 28px rgba(20,69,47,.3)" : undefined }}>{res.score}%</div>
          <p className="mt-4 text-xl font-bold" style={{ fontFamily: SERIF, color: INK }}>{passed ? t("Passed — well done!", "نجحت — أحسنت!") : t(`Not yet — you need ${PASS_SCORE}%`, `ليس بعد — تحتاج ${PASS_SCORE}%`)}</p>
          <div className="mx-auto mt-4 grid max-w-xs grid-cols-3 gap-2 text-center">
            {[[`${res.checked}/${res.total}`, t("words", "كلمة")], [String(res.mistakes), t("mistakes", "أخطاء")], [String(res.score), t("points", "نقطة")]].map(([v, l]) => (
              <div key={l} className="rounded-2xl py-2.5" style={card}><p className="text-lg font-black" style={{ color: INK }}>{v}</p><p className="text-[10.5px] font-bold uppercase tracking-wide" style={{ color: MUTED }}>{l}</p></div>
            ))}
          </div>
          <div className="mt-6 flex gap-2">
            <button onClick={() => setPhase("learn")} className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-black" style={{ background: "#fff", border: `1.5px solid ${LINE}`, color: INK }}><RotateCcw size={16} />{t("Try again", "حاول مرة أخرى")}</button>
            <button onClick={onBack} className="flex flex-1 items-center justify-center rounded-2xl py-3.5 text-sm font-black" style={{ background: GREENX, color: "#fff" }}>{t("Back to the road", "العودة إلى الطريق")}</button>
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
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <button onClick={onClose} aria-label={t("Close", "إغلاق")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: "#fff", border: `1px solid ${LINE}` }}><X size={19} /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold" style={{ color: "#a9731a" }}>{t(chapter.name.en, chapter.name.ar)} · {t(`Day ${day.day}`, `اليوم ${day.day}`)}</p>
            <h2 className="truncate text-xl font-bold leading-tight" style={{ fontFamily: SERIF }}>{t(day.title.en, day.title.ar)}</h2>
          </div>
        </div>

        {stage === null ? (
          <div className="pb-10">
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
          </div>
        ) : (
          <div className="mt-4 flex flex-1 flex-col">
            <MemoStage key={stage} dir={dir} day={day.day} track={STAGE_TRACK[stage] as Track} taskId={day.tasks[stage].id} items={itemsByStage[stage]}
              previous={Array.from({ length: Math.min(5, day.day - 1) }, (_, i) => toRanges(itemsFor(memo, day.day - 1 - i, "quran"))).flat()}
              done={taskDone(stage)} best={scores[`${day.day}-${STAGE_TRACK[stage]}`]} canEdit={canEdit} toggle={toggle} saveScore={saveScore}
              userId={userId} onBack={() => setStage(null)} t={t} />
          </div>
        )}
      </div>
    </motion.div>
  );
}
