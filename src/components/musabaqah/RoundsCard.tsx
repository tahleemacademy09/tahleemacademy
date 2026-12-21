/*
  src/components/musabaqah/RoundsCard.tsx
  Setup card for rounds — shared by the Qur'an and the General Subject wizards.
  Pick "One round", "Preliminary → Final" or "Preliminary → Semi → Final", then say
  how many contestants go through and how many stages each round owns.
*/
import { CalendarClock, Flag, Timer, Trophy } from "lucide-react";
import {
  PRESET_LABEL, applyPreset, presetOf, validateTournament,
  type TournamentPreset, type TournamentSettings,
} from "@/lib/musabaqahTournament";

const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso); if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const FIELD = "w-full rounded-xl border border-white/15 bg-white/[.06] px-3 py-2.5 text-sm text-white outline-none";

export default function RoundsCard({
  value, stageCount, onChange, accent,
}: {
  value: TournamentSettings;
  stageCount: number;
  onChange: (t: TournamentSettings) => void;
  accent: string;
}) {
  const preset = presetOf(value);
  const error = validateTournament(value, stageCount);
  const patchRound = (i: number, p: Partial<TournamentSettings["rounds"][number]>) =>
    onChange({ ...value, rounds: value.rounds.map((r, k) => (k === i ? { ...r, ...p } : r)) });

  return (
    <section className="mb-4 rounded-2xl border p-4" style={{ background: "rgba(15,40,30,.5)", borderColor: accent + "40" }}>
      <h2 className="mb-1 flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wide text-white/85">
        <span style={{ color: accent }}><Flag size={15} /></span> Rounds
      </h2>
      <p className="mb-3 text-[11px] leading-relaxed text-white/50">
        Like a football tournament: the field narrows round by round until the final.
      </p>

      <div className="grid gap-2">
        {(Object.keys(PRESET_LABEL) as TournamentPreset[]).map(k => {
          const on = preset === k;
          return (
            <button key={k} type="button" onClick={() => onChange(applyPreset(k, stageCount, value))}
              className="rounded-xl border px-3 py-2.5 text-left transition-colors"
              style={{ borderColor: on ? accent : "rgba(255,255,255,.12)", background: on ? accent + "1f" : "rgba(255,255,255,.04)" }}>
              <span className="block text-[13px] font-bold text-white">{PRESET_LABEL[k].title}</span>
              <span className="block text-[11px] text-white/50">{PRESET_LABEL[k].hint}</span>
            </button>
          );
        })}
      </div>

      {value.rounds.length > 1 && (
        <>
          <div className="mt-4 grid gap-3">
            {value.rounds.map((r, i) => {
              const last = i === value.rounds.length - 1;
              return (
                <div key={r.key} className="rounded-xl border border-white/10 bg-black/10 p-3">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black" style={{ background: accent, color: "#06131f" }}>
                      {last ? <Trophy size={14} /> : i + 1}
                    </span>
                    <input className={FIELD} value={r.name} onChange={e => patchRound(i, { name: e.target.value })} aria-label="Round name" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-bold text-white/70">Stages in this round</span>
                      <input type="number" min={1} className={FIELD} value={r.stage_count}
                        onChange={e => patchRound(i, { stage_count: Math.max(1, Number(e.target.value) || 1) })} />
                    </label>
                    {!last ? (
                      <label className="block">
                        <span className="mb-1 block text-[11px] font-bold text-white/70">Go through to next</span>
                        <input type="number" min={1} className={FIELD} value={r.advance ?? 1}
                          onChange={e => patchRound(i, { advance: Math.max(1, Number(e.target.value) || 1) })} />
                      </label>
                    ) : (
                      <label className="block">
                        <span className="mb-1 flex items-center gap-1 text-[11px] font-bold text-white/70"><Timer size={11} /> Countdown (sec)</span>
                        <input type="number" min={0} step={5} className={FIELD} value={r.countdown_seconds}
                          onChange={e => patchRound(i, { countdown_seconds: Math.max(0, Number(e.target.value) || 0) })} />
                      </label>
                    )}
                  </div>
                  {i > 0 && (
                    <label className="mt-3 block">
                      <span className="mb-1 flex items-center gap-1 text-[11px] font-bold text-white/70"><CalendarClock size={11} /> Held on (optional date &amp; time)</span>
                      <input type="datetime-local" className={FIELD} value={toLocal(r.starts_at)}
                        onChange={e => patchRound(i, { starts_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
                      <span className="mt-1 block text-[10px] leading-snug text-white/40">Set this when the round is on another day. Contestants who go through are scheduled for it and everyone sees the countdown. Leave empty to continue straight away.</span>
                    </label>
                  )}
                  {!last && (
                    <label className="mt-2 flex items-center gap-2 text-[11px] text-white/55">
                      <Timer size={11} /> Countdown before this round
                      <input type="number" min={0} step={5} className={`${FIELD} !w-20 !py-1`} value={r.countdown_seconds}
                        onChange={e => patchRound(i, { countdown_seconds: Math.max(0, Number(e.target.value) || 0) })} /> sec
                    </label>
                  )}
                </div>
              );
            })}
          </div>

          <label className="mt-4 flex cursor-pointer items-center justify-between gap-3">
            <span>
              <span className="block text-sm font-bold text-white">Scores add up across rounds</span>
              <span className="block text-[11px] text-white/45">Off = every round starts again from zero (the final decides the winner).</span>
            </span>
            <input type="checkbox" checked={value.carry_scores} onChange={e => onChange({ ...value, carry_scores: e.target.checked })}
              className="h-5 w-5" style={{ accentColor: accent }} />
          </label>
        </>
      )}

      {error && <p className="mt-3 text-[11px] font-semibold text-[#fbbf24]">{error}</p>}
    </section>
  );
}
