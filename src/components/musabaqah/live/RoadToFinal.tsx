/*
  src/components/musabaqah/live/RoadToFinal.tsx
  The "road to the final" — one column per round. Those who went through stay
  highlighted, those who were knocked out fade, and a gold line marks where the
  cut-off falls while a round is still being decided. Pure view, driven by
  category_targets.live, so spectators see exactly what the judge sees.
*/
import { Crown, Flag, Trophy } from "lucide-react";
import { scoreInRound, type TournamentLive, type TournamentSettings } from "@/lib/musabaqahTournament";

const GOLD = "#c9a84c";

export default function RoadToFinal({ t, live, accent, meId }: { t: TournamentSettings; live: TournamentLive; accent: string; meId?: string | null }) {
  const by = new Map(live.standings.map(s => [s.id, s]));
  const winner = live.final_ranking?.[0];

  if (t.rounds.length < 2 && !Object.keys(live.fields).length) {
    return <p className="py-8 text-center text-sm text-white/50">This competition has a single round.</p>;
  }

  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max items-stretch gap-3">
        {t.rounds.map((r, i) => {
          const ids = live.fields[String(i)];
          const decided = !!live.fields[String(i + 1)];
          const isCurrent = live.round === i && !live.final_ranking;
          const rows = (ids || []).map(id => {
            const s = by.get(id);
            return { id, name: s?.name || "Contestant", score: scoreInRound(t, s?.rounds, s?.total || 0, i) };
          }).sort((a, b) => b.score - a.score);
          const cut = r.advance;
          return (
            <div key={r.key} className="flex items-stretch gap-3">
              <div className="w-[190px] shrink-0 rounded-2xl border p-3"
                style={{ borderColor: isCurrent ? accent : "rgba(255,255,255,.12)", background: isCurrent ? accent + "14" : "rgba(255,255,255,.04)" }}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-extrabold uppercase tracking-wide text-white/85">{r.name}</span>
                  {isCurrent && <span className="rounded-full px-1.5 py-0.5 text-[9px] font-black text-[#06131f]" style={{ background: accent }}>NOW</span>}
                </div>
                {!ids ? (
                  <p className="py-6 text-center text-[11px] text-white/40">
                    {i > 0 && t.rounds[i - 1].advance ? `Top ${t.rounds[i - 1].advance} from ${t.rounds[i - 1].name}` : "Waiting"}
                  </p>
                ) : (
                  <ol className="grid gap-1">
                    {rows.map((p, k) => {
                      const out = decided && !(live.fields[String(i + 1)] || []).includes(p.id);
                      const through = decided && !out;
                      return (
                        <li key={p.id}>
                          {!decided && cut && k === cut && (
                            <div className="my-1 flex items-center gap-1 text-[9px] font-black uppercase tracking-wider" style={{ color: GOLD }}>
                              <span className="h-px flex-1" style={{ background: GOLD }} /> cut-off <span className="h-px flex-1" style={{ background: GOLD }} />
                            </div>
                          )}
                          <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px]"
                            style={{
                              background: p.id === meId ? accent + "26" : "rgba(255,255,255,.05)",
                              opacity: out ? 0.38 : 1, textDecoration: out ? "line-through" : "none",
                              border: through ? `1px solid ${accent}66` : "1px solid transparent",
                            }}>
                            <span className="w-4 shrink-0 text-center text-[10px] font-black text-white/45">{k + 1}</span>
                            <span className="min-w-0 flex-1 truncate font-semibold text-white">{p.name}</span>
                            <span className="shrink-0 font-black tabular-nums" style={{ color: through ? accent : "rgba(255,255,255,.7)" }}>{p.score}</span>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
                {cut && ids && !decided && (
                  <p className="mt-2 flex items-center gap-1 text-[10px] text-white/45"><Flag size={10} /> Top {cut} go through</p>
                )}
              </div>
              {i < t.rounds.length - 1 && <div className="flex items-center text-white/25">▶</div>}
            </div>
          );
        })}

        <div className="flex items-stretch gap-3">
          <div className="flex items-center text-white/25">▶</div>
          <div className="flex w-[150px] shrink-0 flex-col items-center justify-center rounded-2xl border p-3 text-center"
            style={{ borderColor: winner ? GOLD : "rgba(255,255,255,.12)", background: winner ? GOLD + "18" : "rgba(255,255,255,.04)" }}>
            {winner ? <Crown size={28} color={GOLD} /> : <Trophy size={26} color="rgba(255,255,255,.3)" />}
            <span className="mt-2 text-[10px] font-extrabold uppercase tracking-wide text-white/60">{winner ? "Champion" : "Champion"}</span>
            <span className="mt-1 text-[13px] font-black text-white">{winner ? winner.name : "To be decided"}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
