import { Trophy, Star, MoonStar } from "lucide-react";
import type { TournamentSettings } from "@/lib/musabaqahTournament";

export default function TournamentBracket({ tournament, accent }: { tournament: TournamentSettings; accent: string }) {
  if (!tournament.rounds.length) return null;
  return (
    <section className="mb-4 overflow-hidden rounded-2xl border p-4" style={{ borderColor: "rgba(201,168,76,.42)", background: "linear-gradient(145deg, rgba(7,38,29,.96), rgba(12,54,39,.92))" }}>
      <div className="relative mb-4 overflow-hidden rounded-xl border border-[#c9a84c]/25 px-3 py-3 text-center" style={{ background: "radial-gradient(circle at 50% 0%, rgba(201,168,76,.16), transparent 65%)" }}>
        <div className="absolute inset-0 opacity-[.08]" style={{ backgroundImage: "repeating-linear-gradient(45deg, transparent 0 12px, #d6b65b 12px 13px), repeating-linear-gradient(-45deg, transparent 0 12px, #d6b65b 12px 13px)" }} />
        <div className="relative flex items-center justify-center gap-2 text-[#e2c778]"><MoonStar size={15}/><span className="text-[10px] font-black tracking-[.22em]">TAHLEEM ACADEMY</span><MoonStar size={15}/></div>
        <h3 className="relative mt-1 text-sm font-black text-white">طَرِيقُ الْفَوْزِ وَالتَّمَيُّزِ</h3>
        <p className="relative mt-0.5 text-[10px] text-emerald-100/65">The Path to Excellence · Tournament Bracket</p>
      </div>
      <div className="overflow-x-auto pb-2">
        <div className="flex min-w-max items-stretch gap-3">
          {tournament.rounds.map((round, i) => {
            const final = i === tournament.rounds.length - 1;
            return (
              <div key={round.key} className="flex w-[154px] flex-col justify-center">
                <div className="mb-2 flex items-center justify-center gap-1.5 text-[10px] font-black uppercase tracking-wider" style={{ color: final ? "#e2c778" : "#9bd5b0" }}>
                  {final ? <Trophy size={13}/> : <Star size={11}/>} {round.name}
                </div>
                <div className="grid gap-2">
                  {(final ? ["Finalist 1", "Finalist 2"] : Array.from({length: Math.min(4, Math.max(2, round.advance || 4))}, (_, n) => "Qualifier " + (n + 1))).map((label, n) => (
                    <div key={label} className="rounded-lg border px-2 py-3 text-center" style={{ borderColor: final ? "rgba(201,168,76,.5)" : "rgba(150,205,170,.25)", background: final ? "rgba(201,168,76,.10)" : "rgba(255,255,255,.045)" }}>
                      <span className="block text-[10px] font-bold text-white/80">{label}</span>
                      <span className="mt-0.5 block text-[9px] text-white/35">{n < (round.advance || 0) ? "Advancing" : "To be decided"}</span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-center text-[9px] text-white/45">{round.stage_count} stage{round.stage_count === 1 ? "" : "s"} · {final ? "Championship" : "Top " + (round.advance || "—") + " advance"}</p>
                {round.starts_at && <p className="mt-1 text-center text-[9px] text-[#e2c778]/80">{new Date(round.starts_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>}
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-center text-[9px] text-emerald-100/45">بِسْمِ اللَّهِ · Fair play, knowledge and excellence</p>
    </section>
  );
}
