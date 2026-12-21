import { Check, CircleAlert, Flag, Trophy } from "lucide-react";
import type { TournamentSettings } from "@/lib/musabaqahTournament";

export default function TournamentNextSteps({
  tournament, accent, questions, judges, contestants, registrationOpen,
}: {
  tournament: TournamentSettings | null;
  accent: string;
  questions: number;
  judges: number;
  contestants: number;
  registrationOpen: boolean;
}) {
  if (!tournament || tournament.rounds.length < 2) return null;
  const prep = [
    { label: "Prepare questions", detail: questions ? `${questions} approved questions ready` : "Add and approve the questions for the competition", done: questions > 0 },
    { label: "Assign judges", detail: judges ? `${judges} judge${judges === 1 ? "" : "s"} assigned` : "Assign at least one judge before starting", done: judges > 0 },
    { label: "Admit contestants", detail: contestants ? `${contestants} contestant${contestants === 1 ? "" : "s"} admitted` : "Review registrations and admit contestants", done: contestants > 0 },
    { label: "Registration", detail: registrationOpen ? "Registration is open — close it when ready to begin" : "Open registration if more contestants are needed", done: registrationOpen },
  ];
  return (
    <section className="mb-4 rounded-2xl border p-4" style={{ borderColor: accent + "55", background: "rgba(15,40,30,.42)" }}>
      <div className="mb-1 flex items-center gap-2">
        <Flag size={15} style={{ color: accent }} />
        <h2 className="text-[13px] font-extrabold uppercase tracking-wide text-white/90">Tournament plan</h2>
      </div>
      <p className="mb-3 text-[11px] leading-relaxed text-white/55">This competition has multiple rounds. Follow this sequence from preparation to the trophy.</p>

      <div className="mb-3 rounded-xl border border-white/10 bg-black/15 p-3">
        <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-white/55">Before you go live</p>
        <div className="grid gap-2">
          {prep.map((item, i) => (
            <div key={item.label} className="flex items-center gap-2">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                style={{ background: item.done ? accent : "rgba(251,191,36,.16)", color: item.done ? "#06131f" : "#fbbf24" }}>
                {item.done ? <Check size={12} /> : <CircleAlert size={12} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-bold text-white">{item.label}</p>
                <p className="text-[10px] text-white/45">{item.detail}</p>
              </div>
              <span className="text-[9px] font-black uppercase" style={{ color: item.done ? accent : "#fbbf24" }}>{item.done ? "Ready" : "To do"}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-2">
        {tournament.rounds.map((round, i) => (
          <div key={round.key} className="relative flex gap-3 rounded-xl border border-white/10 bg-white/[.035] p-3">
            <div className="flex w-8 shrink-0 flex-col items-center">
              <span className="flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-black"
                style={{ background: i === tournament.rounds.length - 1 ? "#c9a84c" : accent, color: "#06131f" }}>
                {i === tournament.rounds.length - 1 ? <Trophy size={14} /> : i + 1}
              </span>
              {i < tournament.rounds.length - 1 && <span className="mt-1 h-full min-h-5 w-px bg-white/20" />}
            </div>
            <div className="min-w-0 flex-1 pb-1">
              <p className="text-[12px] font-extrabold text-white">{round.name}</p>
              <p className="mt-0.5 text-[10px] text-white/50">{round.stage_count} stage{round.stage_count === 1 ? "" : "s"} · {round.advance ? `Top ${round.advance} advance` : "The final decides the champion"}</p>
              {i > 0 && round.countdown_seconds > 0 && <p className="mt-1 text-[10px] font-semibold" style={{ color: accent }}>A {round.countdown_seconds}-second countdown starts before this round.</p>}
              {i === 0 ? (
                <p className="mt-1 text-[10px] text-white/65">Next: start the competition and complete this round.</p>
              ) : (
                <p className="mt-1 text-[10px] text-white/65">{i === tournament.rounds.length - 1 ? "Next: announce the results, then release the leaderboard." : `Next: select the ${round.advance || "qualifying"} contestants from the previous round; the countdown then starts automatically.`}</p>
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 rounded-lg px-3 py-2 text-[10px] leading-relaxed text-white/55" style={{ background: accent + "12" }}>
        After each non-final round, the host confirms who qualifies. The next round's countdown starts after that confirmation. You can set a later date and time for a round in the full tournament settings.
      </p>
    </section>
  );
}
