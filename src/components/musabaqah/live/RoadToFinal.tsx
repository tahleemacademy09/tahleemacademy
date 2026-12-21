import { Crown, Flag, Trophy } from "lucide-react";
import { scoreInRound, type TournamentLive, type TournamentSettings } from "@/lib/musabaqahTournament";

const GOLD = "#c9a84c";

export default function RoadToFinal({ t, live, accent, meId, countdown }: {
  t: TournamentSettings; live: TournamentLive; accent: string; meId?: string | null; countdown?: string | null;
}) {
  const by = new Map(live.standings.map(s => [s.id, s]));
  const winner = live.final_ranking?.[0];

  if (t.rounds.length < 2 && !Object.keys(live.fields).length) {
    return <p className="py-5 text-center text-xs text-white/50">This competition has a single round.</p>;
  }

  return (
    <section aria-label="Tournament fixtures" className="w-full">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-[.16em] text-white/65">Road to the trophy</p>
        {live.round < t.rounds.length && <span className="text-[10px] font-bold" style={{ color: accent }}>{t.rounds[live.round]?.name}</span>}
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="flex min-w-max items-stretch gap-2">
          {t.rounds.map((r, i) => {
            const ids = live.fields[String(i)];
            const decided = !!live.fields[String(i + 1)];
            const isCurrent = live.round === i && !live.final_ranking;
            const rows = (ids || []).map(id => {
              const s = by.get(id);
              return { id, name: s?.name || "Qualified contestant", score: scoreInRound(t, s?.rounds, s?.total || 0, i) };
            }).sort((a, b) => b.score - a.score);
            const fixtures: Array<{ a: typeof rows[number]; b?: typeof rows[number] }> = [];
            for (let n = 0; n < Math.ceil(rows.length / 2); n++) {
              const a = rows[n];
              const candidate = rows[rows.length - 1 - n];
              if (a) fixtures.push({ a, b: candidate?.id === a.id ? undefined : candidate });
            }
            const cut = r.advance;
            return (
              <>
              <div key={r.key} className="w-[208px] shrink-0 rounded-xl border p-2.5"
                style={{ borderColor: isCurrent ? accent : "rgba(255,255,255,.13)", background: isCurrent ? accent + "12" : "rgba(255,255,255,.035)" }}>
                <div className="mb-2 flex items-center justify-between gap-1">
                  <span className="truncate text-[10px] font-black uppercase tracking-wide text-white/85">{r.name}</span>
                  {isCurrent && <span className="rounded-full px-1.5 py-0.5 text-[8px] font-black text-[#06131f]" style={{ background: accent }}>NOW</span>}
                </div>
                {!ids ? (
                  <div className="flex min-h-[82px] items-center justify-center rounded-lg border border-dashed border-white/10 px-2 text-center text-[10px] text-white/40">
                    {i > 0 ? `Top ${t.rounds[i - 1].advance || "qualifiers"} from ${t.rounds[i - 1].name}` : "Waiting for contestants"}
                  </div>
                ) : fixtures.length ? (
                  <div className="grid gap-2">
                    {fixtures.map((pair, n) => {
                      const a = pair.a, b = pair.b;
                      const aThrough = decided && !!live.fields[String(i + 1)]?.includes(a.id);
                      const bThrough = b ? decided && !!live.fields[String(i + 1)]?.includes(b.id) : false;
                      return (
                        <div key={a.id} className="relative rounded-lg border border-white/10 bg-black/15 p-1.5">
                          <div className="mb-1 flex items-center justify-between px-1 text-[8px] font-bold uppercase tracking-wider text-white/35">
                            <span>Fixture {n + 1}</span><span>{decided ? "Result" : "Match-up"}</span>
                          </div>
                          {[a, b].filter(Boolean).map((p, j) => {
                            const advanced = j === 0 ? aThrough : bThrough;
                            const knocked = decided && !advanced;
                            return (
                              <div key={p.id} className="flex items-center gap-2 rounded-md px-1.5 py-1"
                                style={{ background: p.id === meId ? accent + "25" : "rgba(255,255,255,.045)", opacity: knocked ? .38 : 1 }}>
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[9px] font-black text-white"
                                  style={{ borderColor: advanced ? accent : "rgba(255,255,255,.25)", background: advanced ? accent + "30" : "rgba(255,255,255,.08)" }}>
                                  {p.name.trim().split(/\\s+/).slice(0,2).map(x=>x[0] || "").join("").toUpperCase()}
                                </span>
                                <span className="min-w-0 flex-1 truncate text-[10px] font-bold text-white">{p.name}</span>
                                <span className="text-[9px] font-black tabular-nums" style={{ color: advanced ? accent : "rgba(255,255,255,.55)" }}>{p.score}</span>
                              </div>
                            );
                          })}
                          {b && <div className="pointer-events-none absolute left-[19px] top-[43px] h-[9px] w-px bg-white/25" />}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-4 text-center text-[10px] text-white/40">Waiting for qualified contestants</p>
                )}
                {cut && ids && <p className="mt-2 flex items-center gap-1 text-[9px] text-white/45"><Flag size={10} /> Top {cut} qualify</p>}
              </div>
              {i < t.rounds.length - 1 && <div className="flex items-center text-lg font-black text-white/35">⟶</div>}
              </>
            );
          })}
          <div className="flex w-[92px] shrink-0 flex-col items-center justify-center rounded-xl border p-2 text-center"
            style={{ borderColor: winner ? GOLD : "rgba(255,255,255,.16)", background: winner ? GOLD + "18" : "rgba(255,255,255,.04)" }}>
            <Trophy size={27} color={GOLD} />
            <span className="mt-1 text-[9px] font-black uppercase tracking-wider text-white/55">Trophy</span>
            {winner && <><Crown size={13} color={GOLD} /><span className="mt-1 max-w-full truncate text-[10px] font-black text-white">{winner.name}</span></>}
          </div>
        </div>
      </div>
      {countdown && (
        <div className="mt-2 flex items-center justify-between rounded-xl border px-3 py-2"
          style={{ borderColor: GOLD + "66", background: GOLD + "14" }}>
          <span className="text-[10px] font-extrabold uppercase tracking-wide text-white/75">Next round · {t.rounds[live.round]?.name || "Starting"}</span>
          <span className="text-base font-black tabular-nums" style={{ color: GOLD }}>{countdown}</span>
        </div>
      )}
      {!countdown && live.phase === "scheduled" && live.scheduled_at && (
        <div className="mt-2 rounded-xl border border-white/10 bg-white/[.04] px-3 py-2 text-center text-[10px] font-bold text-white/60">
          Next round scheduled · {new Date(live.scheduled_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
        </div>
      )}
    </section>
  );
}
