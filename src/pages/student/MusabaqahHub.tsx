import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Trophy, Mic, BookOpen, Crown, ChevronRight } from "lucide-react";

const G = "#0f2d1f";
const GOLD = "#c9a84c";

export default function MusabaqahHub() {
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("teacher");
  const cards = [
    { id: "quiz", icon: <Trophy size={25} />, title: "Qur’an & Subject Quiz", arabic: "مسابقة الأسئلة", description: "Multiple-choice quizzes in Qur’an, Tajweed, Hadith, Fiqh, Arabic and other subjects.", action: isStaff ? "Create or host a quiz" : "Join a quiz", path: "/live-quiz", color: "#c9a84c", tint: "rgba(201,168,76,.12)" },
    { id: "recitation", icon: <Mic size={25} />, title: "Qur’an Recitation", arabic: "مسابقة التلاوة", description: "Take part in a Qur’an recitation competition with live judging and scoring.", action: isStaff ? "Manage recitation competitions" : "Join a competition", path: "/musabaqah/recitation", color: "#4ade80", tint: "rgba(74,222,128,.10)" },
    { id: "subjects", icon: <BookOpen size={25} />, title: "Other Subject Competitions", arabic: "مسابقة المواد", description: "Organise or enter oral competitions in Hadith, Fiqh, Tawheed, Nahw, Seerah and more.", action: isStaff ? "Manage subject competitions" : "View competitions", path: isStaff ? "/musabaqah/general" : "/student/musabaqah/general", color: "#60a5fa", tint: "rgba(96,165,250,.10)" },
  ];
  return (
    <main className="min-h-full px-3 py-5 sm:px-5 sm:py-7" style={{ background: "linear-gradient(160deg,#0f2d1f 0%,#0a1f12 65%,#050f09 100%)", fontFamily: "'Cairo',sans-serif" }}>
      <div className="mx-auto max-w-2xl">
        <header className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: "linear-gradient(135deg,#c9a84c,#8a6b28)", color: G }}><Trophy size={27} /></div>
          <h1 className="text-2xl font-black text-white">Al-Musābaqah</h1>
          <p className="mt-1 text-base" style={{ color: GOLD }}>المسابقة الإسلامية</p>
          <p className="mt-2 text-sm text-white/60">{isStaff ? "Choose what you want to organise." : "Choose a competition to take part in."}</p>
        </header>
        <section className="grid gap-3">
          {cards.map(card => (
            <button key={card.id} type="button" onClick={() => navigate(card.path)} className="flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition active:scale-[.99]" style={{ background: "rgba(255,255,255,.055)", borderColor: card.color + "55" }}>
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
        {isStaff && <p className="mt-4 text-center text-[11px] leading-relaxed text-white/40">Quiz questions and competition settings are managed separately from live recitation judging.</p>}
      </div>
    </main>
  );
}
