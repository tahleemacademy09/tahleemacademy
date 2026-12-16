import { useEffect, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { Crown, Flame, Loader2, Lock, Video, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { DAYS, RAMADAN_YEAR, TOTAL_CYCLES, cycleDays, dayDone } from "@/lib/ramadanJourney";
import { GOLD, GOLD_D, NIGHT } from "./JourneyArt";

type T = (en: string, ar: string) => string;

function Shell({ title, onClose, dir, children }: { title: string; onClose: () => void; dir: string; children: ReactNode }) {
  useEffect(() => { const p = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = p; }; }, []);
  return (
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="absolute inset-0" style={{ background: "rgba(2,8,26,.7)" }} onClick={onClose} />
      <motion.div dir={dir} role="dialog" aria-modal="true" className="relative w-full max-w-md overflow-y-auto rounded-t-3xl p-5 pb-8"
        style={{ maxHeight: "90vh", background: `linear-gradient(180deg,#0e2a4d,${NIGHT})`, border: "1px solid rgba(255,255,255,.14)", color: "#fff" }}
        initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", stiffness: 260, damping: 30 }}>
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full" style={{ background: "rgba(255,255,255,.1)" }}><X size={18} /></button>
        <h2 className="pr-10 text-xl font-black" style={{ color: GOLD }}>{title}</h2>
        {children}
      </motion.div>
    </motion.div>
  );
}

interface Row { user_id: string; full_name: string; points: number; daily_points: number; class_points: number; active_days: number; streak: number; quran_avg: number; hadith_avg: number; matn_avg: number; rank: number }

export function LeaderboardSheet({ userId, onClose, t, dir }: { userId?: string; onClose: () => void; t: T; dir: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    (supabase as any).rpc("ramadan_leaderboard", { p_season: RAMADAN_YEAR, p_limit: 100 })
      .then(({ data, error }: any) => { if (error) setErr(error.message); else setRows((data ?? []).map((r: any) => ({ ...r, points: Number(r.points), daily_points: Number(r.daily_points), class_points: Number(r.class_points), rank: Number(r.rank) }))); });
  }, []);
  return (
    <Shell title={t("Leaderboard", "لوحة المتصدرين")} onClose={onClose} dir={dir}>
      <p className="mt-1 text-xs" style={{ color: "rgba(255,255,255,.7)" }}>{t("Points = daily Read & Reveal scores + 3× your general-class score.", "النقاط = درجات اقرأ وستظهر اليومية + ٣ أضعاف درجة الحصة العامة.")}</p>
      {!rows && !err && <Loader2 className="mx-auto mt-8 animate-spin" color={GOLD} />}
      {err && <p className="mt-4 rounded-xl bg-red-500/20 p-3 text-xs">{err}</p>}
      {rows && !rows.length && <p className="mt-6 text-center text-sm" style={{ color: "rgba(255,255,255,.7)" }}>{t("No scores yet — be the first!", "لا توجد نتائج بعد — كن الأول!")}</p>}
      <ol className="mt-4 space-y-2">
        {rows?.map((r) => {
          const me = r.user_id === userId;
          return (
            <li key={r.user_id} className="rounded-2xl p-3" style={{ background: me ? "rgba(251,191,36,.16)" : "rgba(255,255,255,.07)", border: `1.5px solid ${me ? GOLD : "rgba(255,255,255,.1)"}` }}>
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black" style={{ background: r.rank <= 3 ? GOLD : "rgba(255,255,255,.12)", color: r.rank <= 3 ? GOLD_D : "#fff" }}>
                  {r.rank === 1 ? <Crown size={17} /> : r.rank}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-extrabold">{r.full_name}{me && ` · ${t("you", "أنت")}`}</span>
                <span className="text-end text-base font-black" style={{ color: GOLD }}>{r.points}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 ps-12 text-[11px]" style={{ color: "rgba(255,255,255,.75)" }}>
                <span><Flame size={11} className="inline" color="#fb923c" /> {r.streak}</span>
                <span>{t(`${r.active_days} days`, `${r.active_days} يومًا`)}</span>
                <span>{t("Qur'an", "قرآن")} {r.quran_avg}%</span>
                <span>{t("Hadith", "حديث")} {r.hadith_avg}%</span>
                <span>{t("Mutun", "متون")} {r.matn_avg}%</span>
                {r.class_points > 0 && <span>{t("Class", "الحصة")} +{r.class_points}</span>}
              </div>
            </li>
          );
        })}
      </ol>
    </Shell>
  );
}

interface ClassRow { cycle: number; title: string | null; starts_at: string | null; duration_minutes: number; has_link: boolean }

export function ClassesSheet({ done, userId, live, onClose, t, dir }: { done: ReadonlySet<string>; userId?: string; live: boolean; onClose: () => void; t: T; dir: string }) {
  const [classes, setClasses] = useState<Record<number, ClassRow>>({});
  const [evals, setEvals] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(0);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    (supabase as any).rpc("get_ramadan_classes", { p_season: RAMADAN_YEAR }).then(({ data }: any) => {
      const m: Record<number, ClassRow> = {}; (data ?? []).forEach((r: ClassRow) => { m[r.cycle] = r; }); setClasses(m);
    });
    if (userId) (supabase as any).from("ramadan_class_evaluations").select("cycle,score").eq("user_id", userId).eq("season", RAMADAN_YEAR).then(({ data }: any) => {
      const m: Record<number, number> = {}; (data ?? []).forEach((r: any) => { m[r.cycle] = r.score; }); setEvals(m);
    });
  }, [userId]);
  const join = async (cycle: number) => {
    setBusy(cycle); setMsg("");
    const { data, error } = await (supabase as any).rpc("get_ramadan_class_link", { p_season: RAMADAN_YEAR, p_cycle: cycle });
    setBusy(0);
    if (error || !data) { setMsg(error?.message || t("Your teacher hasn't posted the link yet.", "لم ينشر المعلم الرابط بعد.")); return; }
    window.open(data, "_blank", "noopener");
  };
  const fmt = (iso: string) => new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return (
    <Shell title={t("General revision classes", "حصص المراجعة العامة")} onClose={onClose} dir={dir}>
      <p className="mt-1 text-xs" style={{ color: "rgba(255,255,255,.7)" }}>{t("A class after every 3 days. The Join button opens once you finish all 3 days. Your teacher scores you in class.", "حصة بعد كل ٣ أيام. يظهر زر الانضمام بعد إنهاء الأيام الثلاثة، ويقيّمك المعلم في الحصة.")}</p>
      {msg && <p className="mt-3 rounded-xl bg-amber-500/20 p-3 text-xs font-bold">{msg}</p>}
      <ul className="mt-4 space-y-2">
        {Array.from({ length: TOTAL_CYCLES }, (_, i) => i + 1).map((c) => {
          const ds = cycleDays(c), ready = ds.every((d) => dayDone(DAYS[d - 1], done)), row = classes[c];
          return (
            <li key={c} className="rounded-2xl p-3" style={{ background: "rgba(255,255,255,.07)", border: `1.5px solid ${ready ? GOLD : "rgba(255,255,255,.1)"}`, opacity: ready ? 1 : 0.7 }}>
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: ready ? GOLD : "rgba(255,255,255,.12)", color: ready ? GOLD_D : "#fff" }}>{ready ? <Video size={16} /> : <Lock size={14} />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black">{t(`Class ${c} · days ${ds[0]}–${ds[2]}`, `الحصة ${c} · الأيام ${ds[0]}–${ds[2]}`)}</span>
                  <span className="block text-[11px]" style={{ color: "rgba(255,255,255,.65)" }}>
                    {row?.starts_at ? fmt(row.starts_at) : t("Time to be announced", "الموعد يُعلن لاحقًا")}
                    {evals[c] !== undefined && ` · ${t("your score", "درجتك")} ${evals[c]}%`}
                  </span>
                </span>
                {ready && live !== undefined && (
                  <button onClick={() => join(c)} disabled={busy === c} className="rounded-full px-3 py-1.5 text-xs font-black disabled:opacity-60" style={{ background: GOLD, color: GOLD_D }}>
                    {busy === c ? "…" : t("Join", "انضم")}
                  </button>
                )}
              </div>
              {!ready && <p className="mt-1 ps-12 text-[11px]" style={{ color: "rgba(255,255,255,.55)" }}>{t(`Finish days ${ds[0]}–${ds[2]} to unlock`, `أنهِ الأيام ${ds[0]}–${ds[2]} لتفتح الحصة`)}</p>}
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}

/** true when at least one cycle is finished (used for the dot on the Classes button) */
export const anyCycleReady = (done: ReadonlySet<string>) => Array.from({ length: TOTAL_CYCLES }, (_, i) => cycleDays(i + 1)).some((ds) => ds.every((d) => dayDone(DAYS[d - 1], done)));
