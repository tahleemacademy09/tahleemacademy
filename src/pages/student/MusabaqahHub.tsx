import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Trophy, Mic, Crown, ChevronRight } from "lucide-react";

const GOLD = "#c9a84c";

export default function MusabaqahHub() {
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("teacher");
  const cards = [
    { id: "quran", icon: <Mic size={25} />, title: "Qur’an Musābaqah", arabic: "مسابقة القرآن الكريم", description: "Qur’an recitation competition with live judging, stages and scores.", action: isStaff ? "Manage Qur’an competition" : "View Qur’an competition", path: "/musabaqah/recitation", color: "#4ade80", tint: "rgba(74,222,128,.10)" },
    { id: "quiz", icon: <Trophy size={25} />, title: "Quiz Musābaqah", arabic: "مسابقة الأسئلة", description: "Open Qur’an quizzes and competitions in other Islamic and academic subjects.", action: "Choose a quiz category", path: "/musabaqah/quiz", color: GOLD, tint: "rgba(201,168,76,.12)" },
  ];
  return (
    <main className="min-h-full px-3 py-5 sm:px-5 sm:py-7" style={{ background: "linear-gradient(160deg,#0f2d1f 0%,#0a1f12 65%,#050f09 100%)", fontFamily: "'Cairo',sans-serif" }}>
      <div className="mx-auto max-w-2xl">
        <header className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: "linear-gradient(135deg,#c9a84c,#8a6b28)", color: "#0f2d1f" }}><Trophy size={27} /></div>
          <h1 className="text-2xl font-black text-white">Al-Musābaqah</h1>
          <p className="mt-1 text-base" style={{ color: GOLD }}>المسابقة الإسلامية</p>
          <p className="mt-2 text-sm text-white/60">{isStaff ? "Choose a competition to organise." : "Choose a competition to take part in."}</p>
        </header>
        <section className="grid gap-3">
          {cards.map(card => (
            <button key={card.id} type="button" onClick={() => navigate(card.path)} className="flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition active:scale-[.99]" style={{ background: "rgba(255,255,255,.055)", borderColor: card.color + "66" }}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl" style={{ background: card.tint, color: card.color }}>{card.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-extrabold text-white">{card.title}</span>
                <span className="block text-xs" style={{ color: card.color }}>{card.arabic}</span>
                <span className="mt-1 block text-xs leading-relaxed text-white/60">{card.description}</span>
                <span className="mt-2 block text-xs font-bold" style={{ color: card.color }}>{card.action}</span>
              </span>
              <ChevronRight size={19} className="shrink-0 text-white/50" />
            </button>
          ))}
        </section>
        <button type="button" onClick={() => navigate("/musabaqah/general/leaderboard")} className="mt-4 flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[.03] px-4 py-3 text-left text-sm text-white/75">
          <span className="flex items-center gap-2"><Crown size={17} style={{ color: GOLD }} /> Hall of Fame</span>
          <span className="text-xs text-white/45">Past results <ChevronRight size={15} className="inline" /></span>
        </button>
      </div>
    </main>
  );
}
