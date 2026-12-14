import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { ArrowLeft, BookOpen, GraduationCap, ChevronRight, Trophy } from "lucide-react";

const GOLD = "#c9a84c";

export default function QuizMusabaqahHub() {
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("teacher");
  const options = [
    { id: "quran-quiz", title: "Qur’an Quiz", arabic: "مسابقة القرآن", description: "Run or join live quizzes on Qur’an, Tajweed and related Qur’anic studies.", action: isStaff ? "Create or host a Qur’an quiz" : "Join a Qur’an quiz", path: "/live-quiz", icon: <BookOpen size={24} />, color: "#4ade80" },
    { id: "subject-musabaqah", title: "Subject Musābaqah", arabic: "مسابقة المواد", description: "Competitions in Hadith, Fiqh, Tawheed, Nahw, Seerah and other subjects.", action: isStaff ? "Manage subject competitions" : "View subject competitions", path: isStaff ? "/musabaqah/general" : "/student/musabaqah/general", icon: <GraduationCap size={24} />, color: "#60a5fa" },
  ];
  return (
    <main className="min-h-full px-3 py-5 sm:px-5 sm:py-7" style={{ background: "linear-gradient(160deg,#0f2d1f 0%,#0a1f12 65%,#050f09 100%)", fontFamily: "'Cairo',sans-serif" }}>
      <div className="mx-auto max-w-2xl">
        <button type="button" onClick={() => navigate(-1)} className="mb-5 inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-semibold text-white/75 hover:bg-white/10"><ArrowLeft size={17} /> Back to Musābaqah</button>
        <header className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: "linear-gradient(135deg,#c9a84c,#8a6b28)", color: "#0f2d1f" }}><Trophy size={27} /></div>
          <h1 className="text-2xl font-black text-white">Quiz Musābaqah</h1>
          <p className="mt-1 text-base" style={{ color: GOLD }}>مسابقة الأسئلة</p>
          <p className="mt-2 text-sm text-white/60">Choose the type of quiz or subject competition.</p>
        </header>
        <section className="grid gap-3">
          {options.map(option => (
            <button key={option.id} type="button" onClick={() => navigate(option.path)} className="flex w-full items-center gap-3 rounded-2xl border border-white/10 p-4 text-left transition active:scale-[.99]" style={{ background: "rgba(255,255,255,.055)" }}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl" style={{ background: option.color + "1c", color: option.color }}>{option.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-extrabold text-white">{option.title}</span>
                <span className="block text-xs" style={{ color: option.color }}>{option.arabic}</span>
                <span className="mt-1 block text-xs leading-relaxed text-white/60">{option.description}</span>
                <span className="mt-2 block text-xs font-bold" style={{ color: option.color }}>{option.action}</span>
              </span>
              <ChevronRight size={19} className="shrink-0 text-white/50" />
            </button>
          ))}
        </section>
      </div>
    </main>
  );
}
