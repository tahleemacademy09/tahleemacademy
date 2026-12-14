import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronRight, Trophy } from "lucide-react";

type MusabaqahOption = {
  id: string;
  title: string;
  arabic: string;
  description: string;
  action: string;
  path: string;
  icon: ReactNode;
  accent?: string;
};

type Props = {
  title: string;
  arabic: string;
  description: string;
  options: MusabaqahOption[];
  backPath?: string;
  backLabel?: string;
  showHallOfFame?: boolean;
};

const GOLD = "#c9a84c";

export default function MusabaqahCategoryHub({
  title, arabic, description, options, backPath, backLabel = "Back",
  showHallOfFame = false,
}: Props) {
  const navigate = useNavigate();

  return (
    <>
      {/* Fixed viewport backdrop: remains full-screen even inside standalone route wrappers. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0"
        style={{ background: "linear-gradient(160deg,#0f2d1f 0%,#0a1f12 65%,#050f09 100%)" }} />
      <main className="relative z-10 min-h-screen min-h-[100dvh] w-full px-3 py-5 sm:px-5 sm:py-7"
        style={{ fontFamily: "'Cairo',sans-serif" }}>
      <div className="mx-auto max-w-2xl">
        {backPath && (
          <button type="button" onClick={() => navigate(backPath)}
            className="mb-5 inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-white/75 hover:bg-white/10">
            <ArrowLeft size={17} /> {backLabel}
          </button>
        )}
        <header className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ background: "linear-gradient(135deg,#c9a84c,#8a6b28)", color: "#0f2d1f" }}>
            <Trophy size={27} />
          </div>
          <h1 className="text-2xl font-black text-white">{title}</h1>
          <p className="mt-1 text-base" style={{ color: GOLD }}>{arabic}</p>
          <p className="mt-2 text-sm text-white/60">{description}</p>
        </header>

        <section className="grid gap-3">
          {options.map((option) => {
            const accent = option.accent || GOLD;
            return (
              <button key={option.id} type="button" onClick={() => navigate(option.path)}
                className="flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition active:scale-[.99] hover:bg-white/[.08]"
                style={{ background: "rgba(255,255,255,.055)", borderColor: accent + "66" }}>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: accent + "1c", color: accent }}>{option.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-extrabold text-white">{option.title}</span>
                  <span className="block text-xs" style={{ color: accent }}>{option.arabic}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-white/60">{option.description}</span>
                  <span className="mt-2 block text-xs font-bold" style={{ color: accent }}>{option.action}</span>
                </span>
                <ChevronRight size={19} className="shrink-0 text-white/50" />
              </button>
            );
          })}
        </section>

        {showHallOfFame && (
          <button type="button" onClick={() => navigate("/musabaqah/general/leaderboard")}
            className="mt-4 flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[.03] px-4 py-3 text-left text-sm text-white/75">
            <span className="flex items-center gap-2"><Trophy size={17} style={{ color: GOLD }} /> Hall of Fame</span>
            <span className="text-xs text-white/45">Past results <ChevronRight size={15} className="inline" /></span>
          </button>
        )}
      </div>
      </main>
    </>
  );
}
