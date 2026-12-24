/*
  src/components/musabaqah/live/liveParts.tsx
  Small presentational pieces of the unified live room. No data access here.
*/
import { Crown, Medal, Trophy } from "lucide-react";
import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { championTitle } from "@/components/musabaqah/live/RoundFixtures";
import { remainingSeconds, type RankedEntry, type PublicStanding, type RoundResult } from "@/lib/musabaqahTournament";

export const GOLD = "#c9a84c";
export const mmss = (s: number) => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, "0")}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
const hasArabic = (s?: string | null) => !!s && /[\u0600-\u06FF]/.test(s);

/* ── Timer ─────────────────────────────────────────────────────────── */
export function TimerBlock({ seconds, total, state }: { seconds: number; total: number; state: "idle" | "running" | "stopped" | "up" }) {
  const low = state === "running" && seconds <= 10;
  const pct = total > 0 ? Math.max(0, Math.min(1, seconds / total)) : 0;
  const color = state === "up" ? "#f87171" : low ? "#f87171" : state === "stopped" ? "#fbbf24" : GOLD;
  return (
    <div className="flex flex-col items-center">
      <div className="text-5xl font-black tabular-nums leading-none" style={{ color, textShadow: low ? "0 0 18px #f8717199" : "none" }}>
        {state === "up" ? "00:00" : mmss(seconds)}
      </div>
      <div className="mt-2 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${pct * 100}%`, background: color }} />
      </div>
      <div className="mt-1.5 text-[11px] font-bold uppercase tracking-wider text-white/55">
        {state === "idle" ? "Ready" : state === "running" ? "Answer now" : state === "stopped" ? "Stopped" : "Time’s up"}
      </div>
    </div>
  );
}

/* ── Question ──────────────────────────────────────────────────────── */
export function QuestionCard({ q, number, stageName, large, fill, intro, verse }: { q: any; number?: number | null; stageName?: string | null; large?: boolean; fill?: boolean; intro?: string; verse?: string }) {
  const options: string[] = Array.isArray(q?.options) ? q.options.map((o: any) => (typeof o === "string" ? o : o?.text || String(o))) : [];
  const ar = q?.question_text_ar && q.question_text_ar !== q.question_text;
  return (
    <div className={`w-full min-w-0 rounded-xl border px-2.5 py-2 ${large || verse ? "text-center" : ""} ${fill ? "flex flex-1 flex-col justify-center" : ""}`} style={{ background: "rgba(255,255,255,.06)", borderColor: GOLD + "55" }}>
      <div className="mb-1 flex items-center justify-between gap-2 text-[9px] font-bold uppercase tracking-wide text-white/55">
        <span>{number ? `Question ${number}` : "Question"}{stageName ? ` · ${stageName}` : ""}</span>
        {q?.marks != null && <span style={{ color: GOLD }}>{Number(q.marks)} marks</span>}
      </div>
      {intro && <p dir="rtl" className={`mb-2 text-white/60 ${large ? "text-[15px]" : "text-[12px]"}`} style={{ fontFamily: "'Amiri',serif" }}>{intro}</p>}
      {verse && <p dir="rtl" className={`text-white ${large ? "text-[24px] leading-[1.9]" : "text-[17px] leading-[1.8]"}`} style={{ fontFamily: "'Amiri','Scheherazade New',serif" }}>{verse}</p>}
      <p dir={hasArabic(q?.question_text) ? "rtl" : "auto"} className={`whitespace-pre-wrap font-bold leading-snug text-white ${large ? "text-[16px]" : "text-[12px]"}`}
        style={hasArabic(q?.question_text) ? { fontFamily: "'Amiri','Scheherazade New',serif", fontSize: large ? 24 : 15, lineHeight: large ? 1.55 : 1.35 } : undefined}>
        {q?.question_text}
      </p>
      {ar && <p dir="rtl" className={`mt-1 text-white/90 ${large ? "text-[24px] leading-[1.55]" : "text-[15px] leading-snug"}`} style={{ fontFamily: "'Amiri','Scheherazade New',serif" }}>{String(q.question_text_ar).split(/(⟦[^⟧]*⟧)/).map((part, i) => (part.startsWith("⟦")
        // Red letters only, with no padding, so the Arabic letters stay joined.
        ? <mark key={i} style={{ background: "transparent", color: "#f87171" }}>{part.slice(1, -1)}</mark>
        : part))}</p>}
      {options.length > 0 && (
        <ul className="mt-2 grid gap-1">
          {options.map((o, i) => (
            <li key={i} className="flex items-center gap-2 rounded-lg bg-white/[.07] px-2 py-1.5 text-[12px] text-white">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black text-[#06131f]" style={{ background: GOLD }}>{String.fromCharCode(65 + i)}</span>
              <span dir="auto">{o}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ── Big countdown (before a round / the final) ────────────────────── */
export function CountdownOverlay({ seconds, title, canSkip, onSkip }: { seconds: number; title: string; canSkip: boolean; onSkip: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 text-center"
      style={{ background: "radial-gradient(circle at 50% 40%, #12402a 0%, #04110b 75%)" }}>
      <Trophy size={44} color={GOLD} />
      <p className="mt-4 text-sm font-extrabold uppercase tracking-[.25em] text-white/60">{title}</p>
      <p className="mt-2 text-sm text-white/50">starts in</p>
      <div key={seconds} className="mt-3 text-[120px] font-black leading-none tabular-nums" style={{ color: seconds <= 10 ? "#f87171" : GOLD, animation: "gmPulse .9s ease-out" }}>
        {seconds >= 60 ? mmss(seconds) : seconds}
      </div>
      {canSkip && (
        <button type="button" onClick={onSkip} className="mt-10 rounded-full border border-white/25 px-5 py-2 text-xs font-bold text-white/80">
          Start now
        </button>
      )}
      <style>{`@keyframes gmPulse{0%{transform:scale(1.18);opacity:.4}100%{transform:scale(1);opacity:1}}`}</style>
    </div>
  );
}

/* ── Standings ─────────────────────────────────────────────────────── */
export function StandingsList({ rows, meId, roundNames, carry }: {
  rows: (PublicStanding & { shown: number })[]; meId?: string | null; roundNames: string[]; carry: boolean;
}) {
  if (!rows.length) return <p className="py-8 text-center text-sm text-white/50">No scores yet.</p>;
  return (
    <ol className="grid gap-1.5">
      {rows.map((p, i) => (
        <li key={p.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5"
          style={{ background: p.id === meId ? GOLD + "22" : "rgba(255,255,255,.05)", border: i < 3 ? `1px solid ${GOLD}44` : "1px solid transparent" }}>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black"
            style={{ background: i === 0 ? GOLD : "rgba(255,255,255,.1)", color: i === 0 ? "#06131f" : "#fff" }}>{i + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-bold text-white">{p.name}</span>
            {roundNames.length > 1 && (
              <span className="block truncate text-[10px] text-white/45">
                {roundNames.map((n, k) => `${n}: ${p.rounds[k] ?? 0}`).join(" · ")}{carry ? "" : " · rounds count separately"}
              </span>
            )}
          </span>
          <span className="text-lg font-black tabular-nums" style={{ color: GOLD }}>{p.shown}</span>
        </li>
      ))}
    </ol>
  );
}

/* ── Results ceremony (last place first, building to the winner) ───── */
const ordinal = (n: number) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

export function Ceremony({ ranking, revealIndex, isQuran = true }: { ranking: RankedEntry[]; revealIndex: number; isQuran?: boolean }) {
  const title = championTitle(isQuran);
  const n = ranking.length;
  if (!n) return <p className="py-10 text-center text-white/60">Preparing results…</p>;
  const idx = Math.min(Math.max(revealIndex, 0), n - 1);
  const firstShown = n - 1 - idx;               // index into ranking of the best position revealed so far
  const shown = ranking.map((r, i) => ({ ...r, pos: i + 1, i })).filter(r => r.i >= firstShown);
  const winnerOut = firstShown === 0;
  const latest = shown[0];
  return (
    <div className="py-2">
      <div className="mb-5 text-center">
        <p className="text-[11px] font-extrabold uppercase tracking-[.25em] text-white/50">Results</p>
        {winnerOut ? (
          <div className="mt-3">
            <Crown size={40} color={GOLD} className="mx-auto" />
            <Trophy size={72} color={GOLD} className="mx-auto mt-1" />
            <p dir="rtl" lang="ar" className="mt-3 text-[26px] font-bold leading-relaxed" style={{ color: GOLD, fontFamily: "'Amiri','Scheherazade New',serif" }}>{title.ar}</p>
            <p className="mt-3 text-3xl font-black text-white">{ranking[0].name}</p>
            <p className="mt-1 text-sm font-extrabold uppercase tracking-wide" style={{ color: GOLD }}>is the {title.en}</p>
            <p className="mt-2 text-sm text-white/60">{ranking[0].score} points</p>
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-5xl font-black" style={{ color: GOLD }}>{ordinal(latest.pos)}</p>
            <p className="mt-1 text-2xl font-black text-white">{latest.name}</p>
            <p className="text-sm text-white/55">{latest.score} points</p>
          </div>
        )}
      </div>
      <ol className="grid gap-1.5">
        {shown.map(r => (
          <li key={r.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5"
            style={{ background: r.pos === 1 ? GOLD + "26" : "rgba(255,255,255,.06)", border: r.pos <= 3 ? `1px solid ${GOLD}55` : "1px solid transparent" }}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-black" style={{ background: r.pos <= 3 ? GOLD : "rgba(255,255,255,.1)", color: r.pos <= 3 ? "#06131f" : "#fff" }}>
              {r.pos <= 3 ? <Medal size={14} /> : r.pos}
            </span>
            <span className="flex-1 truncate text-[14px] font-bold text-white">{r.name}</span>
            <span className="font-black tabular-nums" style={{ color: GOLD }}>{r.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ── Break between rounds (e.g. the final is on another day) ───────── */
const two = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso); if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};

export function BreakScreen({ roundName, prevRoundName, scheduledAt, offsetMs, now, results, meId, isHost, onReschedule }: {
  roundName: string; prevRoundName: string; scheduledAt: string | null; offsetMs: number; now: number;
  results?: RoundResult[]; meId?: string | null; isHost: boolean; onReschedule: (iso: string | null) => void;
}) {
  const left = remainingSeconds(scheduledAt, offsetMs, now);
  const d = Math.floor(left / 86400), h = Math.floor((left % 86400) / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
  const [edit, setEdit] = useState(false);
  const [when, setWhen] = useState(toLocalInput(scheduledAt));
  const cell = (v: number, l: string) => (
    <div className="flex w-16 flex-col items-center rounded-xl bg-white/[.07] py-2">
      <span className="text-3xl font-black tabular-nums" style={{ color: left > 0 && left <= 60 ? "#f87171" : GOLD }}>{two(v)}</span>
      <span className="text-[9px] font-bold uppercase tracking-wider text-white/45">{l}</span>
    </div>
  );
  return (
    <div className="grid gap-3">
      <section className="rounded-2xl border p-5 text-center" style={{ borderColor: GOLD + "55", background: GOLD + "10" }}>
        <CalendarClock size={30} color={GOLD} className="mx-auto" />
        <p className="mt-2 text-[11px] font-extrabold uppercase tracking-[.2em] text-white/55">{roundName}</p>
        {scheduledAt ? (
          <>
            <p className="mt-1 text-base font-extrabold text-white">{new Date(scheduledAt).toLocaleString([], { weekday: "long", dateStyle: "medium", timeStyle: "short" })}</p>
            {left > 0 ? (
              <div className="mt-4 flex justify-center gap-2">{d > 0 && cell(d, "days")}{cell(h, "hours")}{cell(m, "min")}{cell(s, "sec")}</div>
            ) : (
              <p className="mt-3 text-sm font-bold" style={{ color: GOLD }}>It is time — waiting for the judge to start {roundName}.</p>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-white/65">The date and time will be announced.</p>
        )}
        {isHost && (
          <div className="mt-4">
            {edit ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-sm text-white outline-none" />
                <button type="button" onClick={() => { onReschedule(when ? new Date(when).toISOString() : null); setEdit(false); }} className="rounded-full px-4 py-2 text-xs font-extrabold text-[#06131f]" style={{ background: GOLD }}>Save</button>
              </div>
            ) : (
              <button type="button" onClick={() => setEdit(true)} className="text-xs font-bold text-white/70 underline">Change date &amp; time</button>
            )}
          </div>
        )}
      </section>

      {results && results.length > 0 && (
        <section className="rounded-2xl border border-white/10 p-4" style={{ background: "rgba(255,255,255,.04)" }}>
          <p className="mb-3 text-xs font-extrabold uppercase tracking-wide text-white/60">{prevRoundName} — result</p>
          <ol className="grid gap-1.5">
            {results.map((r, i) => (
              <li key={r.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5"
                style={{ background: r.id === meId ? GOLD + "22" : "rgba(255,255,255,.05)", opacity: r.advanced ? 1 : 0.6, border: r.advanced ? `1px solid ${GOLD}55` : "1px solid transparent" }}>
                <span className="w-5 text-center text-xs font-black text-white/50">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-white">{r.name}</span>
                <span className="font-black tabular-nums" style={{ color: GOLD }}>{r.score}</span>
                <span className="rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wide" style={{ background: r.advanced ? GOLD : "rgba(255,255,255,.1)", color: r.advanced ? "#06131f" : "rgba(255,255,255,.55)" }}>
                  {r.advanced ? "Through" : "Out"}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-3 text-center text-[11px] text-white/45">Those who are out can watch {roundName} live as spectators.</p>
        </section>
      )}
    </div>
  );
}
