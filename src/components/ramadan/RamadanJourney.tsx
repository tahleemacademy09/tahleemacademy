import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { BookOpen, Check, Crown, Flame, Info, Lock, Moon, RotateCcw, Star, Trophy, Users, X, Zap } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  CHAPTERS, DAYS, RAMADAN_START, RAMADAN_YEAR, TOTAL_DAYS, badgesFor, computeProgress, currentDay, dayCount,
  nextRank, rankFor, unlockedUpTo, type DayStatus, type JourneyDay,
} from "@/lib/ramadanJourney";
import { rowToItem, type MemoItem, type Track } from "@/lib/ramadanMemo";
import JourneyDaySheet from "./JourneyDaySheet";
import { ClassesSheet, LeaderboardSheet, anyCycleReady } from "./JourneyExtras";
import { Burst, GOLD, GOLD_D, GREEN, GREEN_D, Glyph, NIGHT, SceneArt, buzz } from "./JourneyArt";

/* ════════════════════════════════════════════════════════════════════════════════════════════
   Ramadan Journey — a story path of 30 levels. Finish a day's tasks and the traveller walks on to the next one.
   Layout: the path runs BOTTOM → TOP (day 1 at the bottom, the gate of Eid at the top, under the moon).
   ════════════════════════════════════════════════════════════════════════════════════════════ */

/* the road runs BOTTOM → TOP (day 1 at the bottom, the star of Eid at the top) in a gentle S: the days alternate left / right */
const W = 360, STEP = 104, PAD = 104, GAP = 56, AMP = 46, NODE = 44;
const chapterOf = (i: number) => Math.min(2, Math.floor(i / 10));                  // i = 0…29 days, 30 = Eid
const nodeX = (i: number) => (i >= TOTAL_DAYS ? W / 2 : W / 2 + (i % 2 === 0 ? -AMP : AMP));
/* distance from the BOTTOM of the road: day 1 sits at the bottom, the gate of Eid at the top */
const fromBottom = (i: number) => PAD + i * STEP + chapterOf(i) * GAP;
const H = fromBottom(TOTAL_DAYS) + 96;
const nodeY = (i: number) => H - fromBottom(i);
const segD = (k: number) => {
  const x1 = nodeX(k), y1 = nodeY(k), x2 = nodeX(k + 1), y2 = nodeY(k + 1), m = (y2 - y1) * 0.55;
  return `M ${x1} ${y1} C ${x1} ${y1 + m}, ${x2} ${y2 - m}, ${x2} ${y2}`;
};
const pct = (v: number, of: number) => `${(v / of) * 100}%`;

/* ── saving progress: the student's account when possible, this device otherwise ── */
const readLS = (key: string): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); } };
const writeLS = (key: string, s: Set<string>) => { try { localStorage.setItem(key, JSON.stringify([...s])); } catch { /* private mode */ } };

function useJourneyStore(userId: string | undefined, live: boolean) {
  const key = `ramadan_journey_${live ? "live" : "rehearsal"}_${RAMADAN_YEAR}_${userId ?? "anon"}`;
  const [done, setDone] = useState<Set<string>>(() => readLS(key));
  const [cloud, setCloud] = useState(false);          // true when progress is saved to the account
  const [loading, setLoading] = useState(live);
  const cloudRef = useRef(false);

  useEffect(() => {
    let off = false;
    const local = readLS(key);
    if (!live || !userId) { setDone(local); setCloud(false); cloudRef.current = false; setLoading(false); return; }
    setLoading(true);
    (async () => {
      try {
        const { data, error } = await (supabase as any).from("ramadan_journey_progress").select("task_id").eq("user_id", userId).eq("season", RAMADAN_YEAR);
        if (off) return;
        if (error) throw error;
        const remote = new Set<string>((data ?? []).map((r: { task_id: string }) => r.task_id));
        const missing = [...local].filter((id) => !remote.has(id));   // ticked earlier on this device only → push up
        if (missing.length) {
          const { error: e2 } = await (supabase as any).from("ramadan_journey_progress").upsert(missing.map((task_id) => ({ user_id: userId, season: RAMADAN_YEAR, task_id })), { onConflict: "user_id,season,task_id", ignoreDuplicates: true });
          if (!e2) missing.forEach((id) => remote.add(id));
        }
        const merged = new Set([...remote, ...(missing.length ? missing : [])]);
        setDone(merged); writeLS(key, merged); setCloud(true); cloudRef.current = true;
      } catch {
        if (off) return;
        setDone(local); setCloud(false); cloudRef.current = false;    // table missing / offline: keep going on this device
      } finally { if (!off) setLoading(false); }
    })();
    return () => { off = true; };
  }, [key, live, userId]);

  /** `force` true = make sure it is ticked, false = make sure it is not, undefined = flip */
  const toggle = useCallback((taskId: string, force?: boolean) => {
    setDone((prev) => {
      const adding = force ?? !prev.has(taskId);
      if (adding === prev.has(taskId)) return prev;
      const next = new Set(prev);
      if (adding) next.add(taskId); else next.delete(taskId);
      writeLS(key, next);
      if (live && userId && cloudRef.current) {
        const q = adding
          ? (supabase as any).from("ramadan_journey_progress").upsert({ user_id: userId, season: RAMADAN_YEAR, task_id: taskId }, { onConflict: "user_id,season,task_id", ignoreDuplicates: true })
          : (supabase as any).from("ramadan_journey_progress").delete().eq("user_id", userId).eq("season", RAMADAN_YEAR).eq("task_id", taskId);
        Promise.resolve(q).then((r: { error?: unknown }) => { if (r?.error) { cloudRef.current = false; setCloud(false); } }).catch(() => { cloudRef.current = false; setCloud(false); });
      }
      return next;
    });
  }, [key, live, userId]);

  const reset = useCallback(() => { const e = new Set<string>(); setDone(e); writeLS(key, e); }, [key]);
  return { done, toggle, reset, cloud, loading };
}

/* ── best Read & Reveal score of each stage ("day-track" → 0-100): the account when live, this device otherwise ── */
function useScores(userId: string | undefined, live: boolean) {
  const key = `ramadan_scores_${live ? "live" : "rehearsal"}_${RAMADAN_YEAR}_${userId ?? "anon"}`;
  const [scores, setScores] = useState<Record<string, number>>(() => { try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch { return {}; } });
  useEffect(() => {
    if (!live || !userId) return;
    (supabase as any).from("ramadan_daily_scores").select("day,track,score").eq("user_id", userId).eq("season", RAMADAN_YEAR)
      .then(({ data }: any) => { if (data) setScores((prev) => { const n = { ...prev }; data.forEach((r: any) => { n[`${r.day}-${r.track}`] = Math.max(n[`${r.day}-${r.track}`] ?? 0, r.score); }); return n; }); });
  }, [live, userId]);
  const saveScore = useCallback((day: number, track: Track, score: number, mistakes: number) => {
    setScores((prev) => {
      const k = `${day}-${track}`, n = { ...prev, [k]: Math.max(prev[k] ?? 0, score) };
      try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* private mode */ }
      return n;
    });
    if (live && userId) (supabase as any).rpc("submit_ramadan_score", { p_season: RAMADAN_YEAR, p_day: day, p_track: track, p_score: score, p_mistakes: mistakes }).then(() => undefined, () => undefined);
  }, [key, live, userId]);
  return { scores, saveScore };
}

/* the look: warm paper, deep green, a thread of gold — and a serif for titles */
const PAPER = "#f6f1e3", INK = "#12372a", MUTED = "#8b8470", LINE = "#cfc3a3", GOLDW = "#e9a93b";
const SERIF = "'Playfair Display','Fraunces',Georgia,'Times New Roman',serif";

const fmtDate = (day: number) => {
  const [y, m, d] = RAMADAN_START.split("-").map(Number);
  return new Date(y, m - 1, d + day - 1).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
};

const clearStoryMemory = () => { try { Object.keys(localStorage).filter((k) => k.startsWith("ramadan_story_")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ } };

/* ════════════════════════════════ main ════════════════════════════════ */
export default function RamadanJourney() {
  const { t, dir } = useLanguage();
  const { user } = useAuth();
  const reduce = useReducedMotion();
  const today = useMemo(() => currentDay(new Date()), []);
  const live = today >= 1;
  const dateCap = live ? Math.min(today, TOTAL_DAYS) : TOTAL_DAYS;      // before Ramadan: a rehearsal — the date never blocks
  const store = useJourneyStore(user?.id, live);
  const { done } = store;
  const unlocked = useMemo(() => unlockedUpTo(done, dateCap), [done, dateCap]);   // days open ONE AT A TIME
  const { scores, saveScore } = useScores(user?.id, live);
  const [memo, setMemo] = useState<MemoItem[]>([]);
  useEffect(() => {
    (supabase as any).from("ramadan_memo_items").select("*").eq("season", RAMADAN_YEAR).order("sort_order")
      .then(({ data }: any) => setMemo((data ?? []).map(rowToItem)));
  }, []);
  const [boardOpen, setBoardOpen] = useState(false);
  const [classesOpen, setClassesOpen] = useState(false);
  const prog = useMemo(() => computeProgress(done, unlocked, live ? today : TOTAL_DAYS), [done, unlocked, today, live]);
  const badges = useMemo(() => badgesFor(prog, done), [prog, done]);
  const rank = rankFor(prog.daysDone), upNext = nextRank(prog.daysDone);

  const [openDay, setOpenDay] = useState<number | null>(null);
  const [badgesOpen, setBadgesOpen] = useState(false);
  const [rehearsalInfoOpen, setRehearsalInfoOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const say = (m: string) => { setToast(m); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(null), 2600); };
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  /* ── the traveller walks along the path ── */
  const segRefs = useRef<(SVGPathElement | null)[]>([]);
  const target = prog.travelerDay - 1;                 // node index the traveller should stand on
  const standing = useRef(target);
  const [pos, setPos] = useState({ x: nodeX(target), y: nodeY(target) });
  const [walking, setWalking] = useState(false);
  const travelerRef = useRef<HTMLDivElement | null>(null);

  const scrollToTraveler = useCallback((smooth = true) => {
    travelerRef.current?.scrollIntoView({ behavior: smooth && !reduce ? "smooth" : "auto", block: "center" });
  }, [reduce]);

  useEffect(() => { const id = setTimeout(() => scrollToTraveler(false), 120); return () => clearTimeout(id); }, [scrollToTraveler]);

  useEffect(() => {
    const from = standing.current;
    if (from === target) return;
    const forward = target > from;
    const ks = forward ? Array.from({ length: target - from }, (_, i) => from + i) : Array.from({ length: from - target }, (_, i) => from - 1 - i);
    if (reduce) { setPos({ x: nodeX(target), y: nodeY(target) }); standing.current = target; return; }
    let raf = 0, cancelled = false;
    const per = Math.min(700, 2400 / ks.length);
    setWalking(true);
    let idx = 0, t0 = performance.now();
    const frame = (now: number) => {
      if (cancelled) return;
      const path = segRefs.current[ks[idx]];
      const k = Math.min(1, (now - t0) / per);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;      // ease in-out
      if (path) {
        const len = path.getTotalLength();
        const pt = path.getPointAtLength((forward ? e : 1 - e) * len);
        setPos({ x: pt.x, y: pt.y });
      }
      if (k >= 1) { idx++; t0 = now; if (idx >= ks.length) { standing.current = target; setPos({ x: nodeX(target), y: nodeY(target) }); setWalking(false); scrollToTraveler(); return; } }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // keep the traveller in view while walking
    const follow = setInterval(() => scrollToTraveler(), 700);
    return () => { cancelled = true; cancelAnimationFrame(raf); clearInterval(follow); setWalking(false); };
  }, [target, reduce, scrollToTraveler]);

  const openNode = (day: number) => {
    if (day > unlocked) {
      buzz(30);
      if (day > dateCap) say(t(`Day ${day} opens on ${fmtDate(day)}`, `يُفتح اليوم ${day} في ${fmtDate(day)}`));
      else say(t(`Finish Day ${unlocked} first`, `أنهِ اليوم ${unlocked} أولًا`));
      return;
    }
    setOpenDay(day);
  };

  const todayDay = Math.min(prog.travelerDay, unlocked);
  const todayInfo = DAYS[todayDay - 1];
  const allDone = prog.daysDone === TOTAL_DAYS;

  const doneSegments = prog.statuses.map((s) => s === "done");
  const xpToNext = upNext ? upNext.from - prog.daysDone : 0;

  const pctDone = Math.round((prog.daysDone / TOTAL_DAYS) * 100);
  const R = 26, CIRC = 2 * Math.PI * R;

  return (
    <div dir={dir} className="mx-auto w-full max-w-md pb-24 pt-2">
      <style>{`
        @keyframes rj-pulse{0%{box-shadow:0 0 0 0 rgba(233,169,59,.6)}70%{box-shadow:0 0 0 16px rgba(233,169,59,0)}100%{box-shadow:0 0 0 0 rgba(233,169,59,0)}}
        @keyframes rj-glow{0%,100%{filter:drop-shadow(0 0 5px rgba(251,146,60,.5))}50%{filter:drop-shadow(0 0 12px rgba(251,146,60,1))}}
        @media (prefers-reduced-motion: reduce){ .rj-anim{animation:none!important} }
      `}</style>

      <div className="overflow-hidden rounded-[30px]" style={{ background: PAPER, color: INK, boxShadow: "0 12px 40px rgba(18,55,42,.18)" }}>
        {/* ── header ── */}
        <div className="px-3 pb-8 pt-3" style={{ background: "linear-gradient(165deg,#10513a 0%,#0c3a2a 60%,#0a2f23 100%)" }}>
          <p className="text-[9px] font-bold tracking-[0.2em]" style={{ color: GOLDW }}>{t("RAMADAN JOURNEY", "رحلة رمضان")} · {RAMADAN_YEAR}</p>
          <h1 className="mt-1 text-[18px] font-bold leading-[1.15] text-white" style={{ fontFamily: SERIF }}>{t("Walk the road of Ramadan", "سِر في طريق رمضان")}</h1>
          <p className="mt-1 text-[10px]" style={{ color: "rgba(255,255,255,.72)" }}>{t("30 days · 3 chapters", "٣٠ يومًا · ٣ فصول")}</p>
        </div>

        {/* ── summary card, floating over the header ── */}
        <div className="relative z-10 -mt-5 px-2.5">
          <div className="rounded-2xl bg-white p-2.5" style={{ boxShadow: "0 10px 30px rgba(18,55,42,.14)", border: "1px solid rgba(18,55,42,.06)" }}>
            <div className="flex items-center gap-3.5">
              <div className="relative h-[42px] w-[42px] shrink-0" role="img" aria-label={t(`${pctDone}% complete`, `${pctDone}% مكتمل`)}>
                <svg viewBox="0 0 62 62" className="h-full w-full -rotate-90" aria-hidden>
                  <circle cx="31" cy="31" r={R} fill="none" stroke="#efe6cc" strokeWidth="7" />
                  <motion.circle cx="31" cy="31" r={R} fill="none" stroke={GOLDW} strokeWidth="7" strokeLinecap="round" strokeDasharray={CIRC}
                    initial={false} animate={{ strokeDashoffset: CIRC * (1 - prog.daysDone / TOTAL_DAYS) }} transition={{ type: "spring", stiffness: 90, damping: 18 }} />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-[14px] font-extrabold" style={{ fontFamily: SERIF }}>{pctDone}%</span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold leading-tight" style={{ fontFamily: SERIF }}>{t(rank.name.en, rank.name.ar)}</p>
                <p className="mt-0.5 text-[11px]" style={{ color: MUTED }}>{t(`${prog.daysDone} of ${TOTAL_DAYS} days`, `${prog.daysDone} من ${TOTAL_DAYS} يومًا`)}</p>
              </div>
              <div className="text-end">
                <p className="text-[17px] font-bold leading-none" style={{ color: GOLDW, fontFamily: SERIF }}>{prog.xp}</p>
                <p className="mt-1 text-[11px]" style={{ color: MUTED }}>XP</p>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-1 border-t pt-2" style={{ borderColor: "#efe9d8" }}>
              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-extrabold" style={{ background: "#fdeedb", color: "#b45309" }} aria-label={t("Daily streak", "سلسلة الأيام")}>
                <Flame size={14} className={prog.streak > 0 ? "rj-anim" : ""} style={prog.streak > 0 ? { animation: "rj-glow 2s ease-in-out infinite" } : { opacity: 0.45 }} /> {prog.streak}
              </span>
              <span className="min-w-0 flex-1 truncate text-[10px]" style={{ color: MUTED }}>
                {upNext ? t(`${xpToNext} more day${xpToNext === 1 ? "" : "s"} to ${upNext.name.en}`, `${xpToNext} للوصول إلى «${upNext.name.ar}»`) : t("Highest rank reached", "بلغتَ أعلى رتبة")}
              </span>
              <button onClick={() => setBadgesOpen(true)} className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[10px] font-extrabold" style={{ background: INK, color: "#fff" }} aria-label={t("Badges", "الأوسمة")}>
                <Trophy size={13} color={GOLDW} /> {t("Badges", "الأوسمة")}
              </button>
              <button onClick={() => setBoardOpen(true)} className="inline-flex shrink-0 items-center rounded-full p-2" style={{ background: "#fdeedb", color: "#b45309" }} aria-label={t("Leaderboard", "المتصدرون")}><Crown size={14} /></button>
              <button onClick={() => setClassesOpen(true)} className="relative inline-flex shrink-0 items-center rounded-full p-2" style={{ background: "#e5f0ea", color: INK }} aria-label={t("Classes", "الحصص")}>
                <Users size={14} />{anyCycleReady(done) && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full" style={{ background: "#dc2626" }} />}
              </button>
            </div>
          </div>

          {!live && (
            <div className="mt-2 flex items-center justify-end gap-1.5">
              <button type="button" onClick={() => setRehearsalInfoOpen((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[10px] font-semibold"
                style={{ background: "#fbefd0", color: "#7c4a12" }} aria-expanded={rehearsalInfoOpen}>
                <Info size={13} /> {t("Rehearsal info", "معلومات التجربة")}
              </button>
              <button aria-label={t("Reset rehearsal", "إعادة التجربة")} title={t("Reset", "إعادة")}
                onClick={() => { store.reset(); clearStoryMemory(); standing.current = 0; setPos({ x: nodeX(0), y: nodeY(0) }); }}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full"
                style={{ background: "#fbefd0", color: "#7c4a12" }}>
                <RotateCcw size={13} />
              </button>
            </div>
          )}
          {!live && rehearsalInfoOpen && (
            <div className="mt-1 rounded-xl px-3 py-2 text-[10px] leading-relaxed"
              style={{ background: "#fbefd0", border: "1px solid #ecd58f", color: "#7c4a12" }}>
              {t(`Practice mode. Ramadan starts ${fmtDate(1)}. Days unlock one at a time. Practice progress is stored on this device only, not in your account.`, `وضع تجريبي. يبدأ رمضان ${fmtDate(1)}. تُفتح الأيام بالتتابع، ويُحفظ التقدم على هذا الجهاز فقط وليس في حسابك.`)}
            </div>
          )}
          {live && !store.cloud && !store.loading && (
            <p className="mt-3 rounded-2xl px-3 py-2 text-xs" style={{ background: "#efe9d8", color: MUTED }}>
              {t("Your progress is being saved on this device only for now.", "يُحفظ تقدّمك على هذا الجهاز فقط حاليًا.")}
            </p>
          )}

          {/* ── today, slim ── */}
          {!allDone && (
            <button onClick={() => openNode(todayDay)} className="mt-2 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start" style={{ background: INK, color: "#fff" }}>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: GOLDW }}><BookOpen size={17} color="#5a3408" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] font-extrabold">{t(`Day ${todayDay}`, `اليوم ${todayDay}`)} · {t(todayInfo.title.en, todayInfo.title.ar)}</span>
                <span className="block text-[10px]" style={{ color: "rgba(255,255,255,.7)" }}>{dayCount(todayInfo, done)}/{todayInfo.tasks.length} {t("stages", "مراحل")}</span>
              </span>
              <span className="rounded-full px-2.5 py-1 text-[10px] font-black" style={{ background: GOLDW, color: "#5a3408" }}>{dayCount(todayInfo, done) ? t("Continue", "تابع") : t("Start", "ابدأ")}</span>
            </button>
          )}
        </div>

        {/* ── the road ── */}
        <div dir="ltr" className="relative mt-2" style={{ aspectRatio: `${W} / ${H}` }}>
          <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            {Array.from({ length: TOTAL_DAYS }, (_, k) => <path key={`b${k}`} ref={(el) => { segRefs.current[k] = el; }} d={segD(k)} fill="none" stroke={LINE} strokeWidth="4.5" strokeLinecap="round" strokeDasharray="0.5 11" />)}
            {Array.from({ length: TOTAL_DAYS }, (_, k) => (
              <motion.path key={`l${k}`} d={segD(k)} fill="none" stroke={GOLDW} strokeWidth="5.5" strokeLinecap="round"
                initial={false} animate={{ pathLength: doneSegments[k] ? 1 : 0, opacity: doneSegments[k] ? 1 : 0 }} transition={{ duration: reduce ? 0 : 0.9, ease: "easeInOut" }} />
            ))}
          </svg>

          {/* chapter headings */}
          {CHAPTERS.map((c, ci) => {
            const y = ci === 0 ? nodeY(0) + 62 : nodeY(c.from - 2) + (nodeY(c.from - 1) - nodeY(c.from - 2)) / 2;
            return (
              <div key={ci} className="absolute left-1/2 z-[1] w-[84%] -translate-x-1/2 -translate-y-1/2 text-center" style={{ top: pct(y, H) }}>
                <div className="flex items-center gap-2.5">
                  <span className="h-px flex-1" style={{ background: `linear-gradient(90deg,transparent,${GOLDW})` }} />
                  <span className="text-[10px] font-extrabold tracking-[0.2em]" style={{ color: "#a9731a" }}>{t(`CHAPTER ${ci + 1} · DAYS ${c.from}–${c.to}`, `الفصل ${ci + 1} · الأيام ${c.from}–${c.to}`)}</span>
                  <span className="h-px flex-1" style={{ background: `linear-gradient(270deg,transparent,${GOLDW})` }} />
                </div>
                <div className="mt-1 text-[19px] font-bold leading-tight" style={{ fontFamily: SERIF, color: INK }}>{t(c.name.en, c.name.ar)}</div>
              </div>
            );
          })}

          {/* the days */}
          {DAYS.map((d, i) => (
            <Node key={d.day} d={d} i={i} status={prog.statuses[i]} count={dayCount(d, done)} current={prog.travelerDay === d.day} onOpen={() => openNode(d.day)} t={t} />
          ))}

          {/* Eid: the star at the end of the road */}
          <button onClick={() => (allDone ? setOpenDay(TOTAL_DAYS + 1) : say(t("Finish all 30 days to open the gate of Eid", "أتمّ الأيام الثلاثين لتفتح باب العيد")))}
            className="absolute z-[2]" style={{ left: pct(nodeX(TOTAL_DAYS), W), top: pct(nodeY(TOTAL_DAYS), H), transform: "translate(-50%,-50%)" }} aria-label={t("Eid Mubarak", "عيد مبارك")}>
            <span className={`flex items-center justify-center rounded-full ${allDone ? "rj-anim" : ""}`}
              style={{ width: NODE + 8, height: NODE + 8, background: allDone ? `radial-gradient(circle at 35% 30%,#ffe9a8,${GOLDW})` : "#fff", border: `2.5px solid ${allDone ? "#fff" : LINE}`, boxShadow: allDone ? "0 0 22px rgba(233,169,59,.7)" : "0 2px 8px rgba(18,55,42,.08)", animation: allDone ? "rj-pulse 2s infinite" : undefined }}>
              <Star size={24} fill={allDone ? "#7c4a12" : "none"} color={allDone ? "#7c4a12" : INK} />
            </span>
            <span className="mt-1.5 block text-center text-[15px] font-bold" style={{ fontFamily: SERIF, color: INK }}>{t("Eid Mubarak", "عيد مبارك")}</span>
            <span className="block text-center text-[11px]" style={{ color: MUTED }}>{t("The gate of Eid", "باب العيد")}</span>
          </button>

          {/* "you are here": a gold crescent that walks the road */}
          <div ref={travelerRef} className="pointer-events-none absolute z-[3]" style={{ left: pct(pos.x, W), top: pct(pos.y, H), transform: "translate(-50%,-50%)" }}>
            <motion.div animate={reduce || walking ? { scale: 1 } : { scale: [1, 1.07, 1] }} transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              className="rj-anim flex items-center justify-center rounded-full"
              style={{ width: NODE, height: NODE, background: `radial-gradient(circle at 35% 30%,#ffe9a8,${GOLDW} 70%)`, border: "3px solid #fff", boxShadow: "0 0 0 5px rgba(233,169,59,.28), 0 6px 18px rgba(233,169,59,.55)" }}>
              <Moon size={20} color="#5a3408" fill="#5a3408" />
            </motion.div>
          </div>
        </div>
      </div>

      {/* ── today's story button ── */}
      {!allDone && (
        <div className="sticky bottom-4 z-30 mt-4 flex justify-center">
          <motion.button whileTap={{ scale: 0.96 }} onClick={() => { scrollToTraveler(); setTimeout(() => openNode(todayDay), 450); }}
            className="inline-flex items-center gap-2.5 rounded-full px-5 py-3 text-sm font-extrabold shadow-xl" style={{ background: INK, color: "#fff", border: `1.5px solid ${GOLDW}` }}>
            <BookOpen size={17} color={GOLDW} />
            {t(`Day ${todayDay}`, `اليوم ${todayDay}`)} · {dayCount(todayInfo, done)}/{todayInfo.tasks.length}
          </motion.button>
        </div>
      )}

      {/* ── toast ── */}
      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
            className="fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full px-4 py-2 text-sm font-bold shadow-xl" style={{ background: INK, color: "#fff" }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── sheets ── */}
      <AnimatePresence>
        {openDay !== null && openDay <= TOTAL_DAYS && (
          <JourneyDaySheet key={`day-${openDay}`} day={DAYS[openDay - 1]} done={done} toggle={store.toggle} scores={scores} saveScore={saveScore} memo={memo}
            canEdit={openDay <= unlocked} streak={prog.streak} userId={user?.id} onClose={() => setOpenDay(null)} t={t} dir={dir} />
        )}
        {openDay === TOTAL_DAYS + 1 && <Finale key="eid" onClose={() => setOpenDay(null)} xp={prog.xp} best={prog.bestStreak} t={t} dir={dir} />}
        {boardOpen && <LeaderboardSheet key="board" userId={user?.id} onClose={() => setBoardOpen(false)} t={t} dir={dir} />}
        {classesOpen && <ClassesSheet key="classes" done={done} userId={user?.id} live={live} onClose={() => setClassesOpen(false)} t={t} dir={dir} />}
        {badgesOpen && <BadgesSheet key="badges" badges={badges} onClose={() => setBadgesOpen(false)} t={t} dir={dir} />}
      </AnimatePresence>
    </div>
  );
}

/* ── one day on the road: a clean medallion, and its title + date beside it ── */
function Node({ d, i, status, count, current, onOpen, t }: { d: JourneyDay; i: number; status: DayStatus; count: number; current: boolean; onOpen: () => void; t: (en: string, ar: string) => string }) {
  const x = nodeX(i), y = nodeY(i);
  const onLeft = x < W / 2;                              // the label sits on the outside, like the number is on the inside
  const locked = status === "locked", done = status === "done";
  return (
    <div className="absolute z-[2]" style={{ left: pct(x, W), top: pct(y, H), transform: "translate(-50%,-50%)", width: NODE, height: NODE }}>
      <motion.button onClick={onOpen} whileTap={{ scale: 0.92 }} whileHover={locked ? undefined : { scale: 1.06 }}
        aria-label={t(`Day ${d.day}: ${d.title.en}`, `اليوم ${d.day}: ${d.title.ar}`)}
        className="relative flex h-full w-full items-center justify-center rounded-full"
        style={{
          background: done ? "#14452f" : "#fff", color: done ? GOLDW : locked ? "#b9b096" : INK,
          border: done ? "2.5px solid #0e3322" : `2.5px solid ${locked ? "#e3dcc3" : status === "partial" ? GOLDW : LINE}`,
          boxShadow: done ? "0 4px 12px rgba(20,69,47,.35)" : "0 2px 8px rgba(18,55,42,.08)",
        }}>
        {done ? <Check size={22} strokeWidth={3.4} /> : locked ? <Lock size={15} /> : <span className="text-[17px] font-bold" style={{ fontFamily: SERIF }}>{d.day}</span>}
        {d.qadr && !locked && <Star size={15} fill={GOLDW} color={GOLDW} className="absolute -right-1.5 -top-1.5" />}
      </motion.button>
      <div className="pointer-events-none absolute top-1/2 w-[96px] -translate-y-1/2"
        style={{ [onLeft ? "right" : "left"]: `calc(100% + 11px)`, textAlign: onLeft ? "right" : "left", opacity: locked ? 0.55 : 1 } as any}>
        <p className="text-[13.5px] font-bold leading-[1.22]" style={{ fontFamily: SERIF, color: INK }}>{t(d.title.en, d.title.ar)}</p>
        <p className="mt-0.5 text-[10.5px] leading-tight" style={{ color: MUTED }}>
          {current ? t(`Now · ${count}/${d.tasks.length} quests`, `الآن · ${count}/${d.tasks.length}`) : `${t(`Day ${d.day}`, `اليوم ${d.day}`)} · ${fmtDate(d.day)}`}
        </p>
        {current && <span className="mt-1 inline-block rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide" style={{ background: "#fbe7b5", color: "#a8650c" }}>+{d.tasks.reduce((a, x) => a + x.xp, 0)} XP</span>}
      </div>
    </div>
  );
}

/* ── bottom sheet shell ── */
function Sheet({ children, onClose, dir, tall = false }: { children: React.ReactNode; onClose: () => void; dir: string; tall?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0" style={{ background: "rgba(2,8,26,.7)" }} onClick={onClose} />
      <motion.div dir={dir} role="dialog" aria-modal="true"
        className="relative w-full max-w-md overflow-y-auto rounded-t-3xl p-5 pb-8"
        style={{ maxHeight: tall ? "94vh" : "88vh", background: `linear-gradient(180deg,#0e2a4d,${NIGHT})`, border: "1px solid rgba(255,255,255,.14)", color: "#fff" }}
        initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 260, damping: 30 }}>
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.1)" }}><X size={18} /></button>
        {children}
      </motion.div>
    </motion.div>
  );
}

function Finale({ onClose, xp, best, t, dir }: { onClose: () => void; xp: number; best: number; t: (en: string, ar: string) => string; dir: string }) {
  return (
    <Sheet onClose={onClose} dir={dir}>
      <Burst big />
      <div className="py-6 text-center">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 12 }}
          className="mx-auto flex h-20 w-20 items-center justify-center rounded-full" style={{ background: `radial-gradient(circle,#fef3c7,${GOLD})`, boxShadow: "0 0 40px rgba(251,191,36,.8)" }}>
          <Trophy size={38} color={GOLD_D} />
        </motion.div>
        <h2 className="mt-4 text-3xl font-black" style={{ color: GOLD }}>{t("Eid Mubarak!", "عيد مبارك!")}</h2>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed" style={{ color: "#e2e8f0" }}>
          {t("You walked the whole road, day after day. Taqabbal Allahu minna wa minkum.", "قطعتَ الطريق كله يومًا بعد يوم. تقبّل الله منا ومنكم.")}
        </p>
        <div className="mt-4 flex justify-center gap-3 text-sm font-bold">
          <span className="rounded-xl px-3 py-2" style={{ background: "rgba(255,255,255,.08)" }}><Zap size={14} className="inline" color={GOLD} /> {xp} XP</span>
          <span className="rounded-xl px-3 py-2" style={{ background: "rgba(255,255,255,.08)" }}><Flame size={14} className="inline" color="#fb923c" /> {t(`Best streak ${best}`, `أطول سلسلة ${best}`)}</span>
        </div>
      </div>
    </Sheet>
  );
}

function BadgesSheet({ badges, onClose, t, dir }: { badges: ReturnType<typeof badgesFor>; onClose: () => void; t: (en: string, ar: string) => string; dir: string }) {
  const Icon = { flame: Flame, star: Star, moon: Moon, trophy: Trophy } as const;
  return (
    <Sheet onClose={onClose} dir={dir}>
      <h2 className="pr-10 text-xl font-black" style={{ color: GOLD }}>{t("Your badges", "أوسمتك")}</h2>
      <p className="mt-1 text-xs" style={{ color: "rgba(255,255,255,.7)" }}>{badges.filter((b) => b.earned).length}/{badges.length}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {badges.map((b) => {
          const I = Icon[b.icon];
          return (
            <div key={b.id} className="flex items-center gap-3 rounded-2xl p-3" style={{ background: b.earned ? "rgba(251,191,36,.16)" : "rgba(255,255,255,.05)", border: `1.5px solid ${b.earned ? GOLD : "rgba(255,255,255,.1)"}`, opacity: b.earned ? 1 : 0.5 }}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: b.earned ? GOLD : "rgba(255,255,255,.1)" }}>
                {b.earned ? <I size={20} color={GOLD_D} /> : <Lock size={16} color="rgba(255,255,255,.6)" />}
              </span>
              <span className="text-xs font-bold leading-tight">{t(b.name.en, b.name.ar)}</span>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
