import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Trophy } from "lucide-react";
import {
  MusabaqahShell, MusabaqahHeader, MusabaqahOptionCard, MK_GOLD,
} from "@/components/musabaqah/MusabaqahKit";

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

export default function MusabaqahCategoryHub({
  title, arabic, description, options, backPath, backLabel = "Back",
  showHallOfFame = false,
}: Props) {
  const navigate = useNavigate();

  return (
    <MusabaqahShell>
      <MusabaqahHeader
        title={title} arabic={arabic} subtitle={description}
        onBack={backPath ? () => navigate(backPath) : undefined} backLabel={backLabel}
      />

      <section className="grid gap-3">
        {options.map((o) => (
          <MusabaqahOptionCard key={o.id} icon={o.icon} title={o.title} arabic={o.arabic}
            description={o.description} action={o.action} accent={o.accent || MK_GOLD}
            onClick={() => navigate(o.path)} />
        ))}
      </section>

      {showHallOfFame && (
        <button type="button" onClick={() => navigate("/musabaqah/general/leaderboard")}
          className="mt-4 flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[.03] px-4 py-3 text-left text-sm text-white/75">
          <span className="flex items-center gap-2"><Trophy size={17} style={{ color: MK_GOLD }} /> Hall of Fame</span>
          <span className="text-xs text-white/45">Past results <ChevronRight size={15} className="inline" /></span>
        </button>
      )}
    </MusabaqahShell>
  );
}
