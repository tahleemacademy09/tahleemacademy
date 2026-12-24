/*
  src/components/musabaqah/live/RoundFixtures.tsx
  The screens between two knockout rounds: the round's leaderboard, then the
  "road to the cup" with the qualifiers on both sides and the trophy in the middle.
  Presentational only.
*/
import { Trophy } from "lucide-react";

const GOLD = "#c9a84c";
const AMIRI = { fontFamily: "'Amiri','Scheherazade New',serif" };

export const championTitle = (isQuran: boolean) => isQuran
  ? { ar: "قَارِئُ أَكَادِيمِيَّةِ التَّعْلِيمِ", en: "Qaarii of Tahleem Academy" }
  : { ar: "بَطَلُ أَكَادِيمِيَّةِ التَّعْلِيمِ", en: "Champion of Tahleem Academy" };

export type Qualifier = { id: string; name: string; score: number };

export function RoundLeaderboard({ roundName, rows, meId }: {
  roundName: string; rows: { id: string; name: string; score: number; advanced: boolean }[]; meId?: string | null;
}) {
  return (
    <div className="mx-auto w-full max-w-md">
      <p className="text-center text-[11px] font-black uppercase tracking-[.22em] text-white/55">{roundName}</p>
      <h2 className="mt-1 text-center text-2xl font-black text-white">Leaderboard</h2>
      <ol className="mt-4 grid gap-1.5">
        {rows.map((r, i) => (
          <li key={r.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5"
            style={{ background: r.id === meId ? GOLD + "30" : "rgba(255,255,255,.06)", border: `1px solid ${r.advanced ? GOLD + "88" : "transparent"}`, opacity: r.advanced ? 1 : 0.55 }}>
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black"
              style={{ background: r.advanced ? GOLD : "rgba(255,255,255,.12)", color: r.advanced ? "#06131f" : "#fff" }}>{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[14px] font-bold text-white">{r.name}</span>
            <span className="text-lg font-black tabular-nums" style={{ color: GOLD }}>{r.score}</span>
            <span className="w-14 text-right text-[9px] font-black uppercase tracking-wide" style={{ color: r.advanced ? "#4ade80" : "rgba(255,255,255,.45)" }}>{r.advanced ? "Through" : "Out"}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Bracket order: leader and last qualifier on opposite ends, like a cup draw. */
function draw(list: Qualifier[]) {
  const left: Qualifier[][] = [], right: Qualifier[][] = [];
  const half = Math.ceil(list.length / 2);
  for (let i = 0; i < half; i++) {
    const a = list[i], b = list[list.length - 1 - i];
    (i % 2 === 0 ? left : right).push(b && b.id !== a.id ? [a, b] : [a]);
  }
  return { left, right };
}

export function CupFixtures({ roundName, qualifiers, isQuran, meId }: {
  roundName: string; qualifiers: Qualifier[]; isQuran: boolean; meId?: string | null;
}) {
  const { left, right } = draw(qualifiers);
  // A single match-up (e.g. two finalists) sits one on each side of the cup.
  const sides = qualifiers.length === 2 ? { left: [[qualifiers[0]]], right: [[qualifiers[1]]] } : { left, right };
  const title = championTitle(isQuran);

  const column = (groups: Qualifier[][], side: "left" | "right") => (
    <div className="flex min-w-0 flex-col justify-center gap-4">
      {groups.map(group => (
        <div key={group[0].id} className="relative flex flex-col gap-1.5" style={side === "left" ? { paddingRight: 10 } : { paddingLeft: 10 }}>
          {group.map(q => (
            <div key={q.id} className="rounded-lg border px-1.5 py-1.5 text-center"
              style={{ borderColor: q.id === meId ? GOLD : "rgba(255,255,255,.18)", background: q.id === meId ? GOLD + "30" : "rgba(255,255,255,.07)" }}>
              <span className="line-clamp-2 break-words text-[11px] font-extrabold leading-tight text-white">{q.name}</span>
              <span className="text-[10px] font-black tabular-nums" style={{ color: GOLD }}>{q.score}</span>
            </div>
          ))}
          {/* the bracket line that joins the pair and points at the cup */}
          <span aria-hidden className="absolute bottom-[22%] top-[22%]" style={{ [side === "left" ? "right" : "left"]: 4, width: 2, background: GOLD + "99" }} />
          <span aria-hidden className="absolute top-1/2" style={{ [side === "left" ? "right" : "left"]: -4, width: 8, height: 2, background: GOLD + "99" }} />
        </div>
      ))}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-md">
      <p className="text-center text-[11px] font-black uppercase tracking-[.22em] text-white/55">Fixtures</p>
      <h2 className="mt-1 text-center text-2xl font-black text-white">{roundName}</h2>
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)_minmax(0,.95fr)_minmax(0,1fr)] items-stretch gap-1">
        {column(sides.left, "left")}
        <div className="flex flex-col items-center justify-center text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-full" style={{ background: `radial-gradient(circle, ${GOLD}55 0%, transparent 70%)` }}>
            <Trophy size={52} color={GOLD} />
          </div>
          <p dir="rtl" lang="ar" className="mt-2 text-[17px] font-bold leading-relaxed" style={{ ...AMIRI, color: GOLD }}>{title.ar}</p>
          <p className="mt-1 text-[11px] font-black uppercase leading-tight tracking-wide text-white">{title.en}</p>
        </div>
        {column(sides.right, "right")}
      </div>
    </div>
  );
}
