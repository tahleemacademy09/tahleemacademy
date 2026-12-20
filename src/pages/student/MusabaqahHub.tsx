import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { BookOpen, GraduationCap, Mic, Plus, ChevronDown } from "lucide-react";
import MusabaqahCategoryHub from "@/components/musabaqah/MusabaqahCategoryHub";
import { MusabaqahShell, MusabaqahHeader, MusabaqahButton, ACCENT } from "@/components/musabaqah/MusabaqahKit";

const GOLD = "#c9a84c";
type CompetitionType = "quran" | "general" | "quiz";

export default function MusabaqahHub() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const isStaff = hasRole("admin") || hasRole("teacher");
  const [type, setType] = useState<CompetitionType>("quran");

  // Staff enter through one Create New screen. Quiz keeps its existing flow;
  // Qur'an and General Subject use their dedicated competition setup flows.
  if (isStaff) {
    const destinations: Record<CompetitionType, string> = {
      quran: "/musabaqah/quran/new",
      general: "/musabaqah/general?create=1",
      quiz: "/musabaqah/quiz",
    };
    const selected = {
      quran: { title: "Qur’an Musābaqah", arabic: "مسابقة القرآن الكريم", detail: "Recitation, memorisation, Tajweed and Qur’anic performance.", accent: ACCENT.quran, icon: <Mic size={22} /> },
      general: { title: "General Subject Musābaqah", arabic: "مسابقة المواد", detail: "Hadith, Fiqh, Tawheed, Nahw, Seerah and other non-Qur’an subjects.", accent: ACCENT.subject, icon: <GraduationCap size={22} /> },
      quiz: { title: "Quiz Musābaqah", arabic: "مسابقة الأسئلة", detail: "Keep using the existing quiz creation and management experience.", accent: GOLD, icon: <BookOpen size={22} /> },
    }[type];

    return (
      <MusabaqahShell maxWidth={560}>
        <MusabaqahHeader title="Al-Musābaqah" arabic="المسابقة الإسلامية"
          subtitle="Create a new competition. Choose its type to open the correct setup."
          icon={<TrophyIcon />} accent={GOLD} />
        <section className="rounded-2xl border p-4 sm:p-5" style={{ background: "rgba(22,61,40,.62)", borderColor: "rgba(201,168,76,.35)" }}>
          <label htmlFor="musabaqah-type" className="mb-2 block text-sm font-extrabold text-white">Competition type</label>
          <div className="relative">
            <select id="musabaqah-type" value={type} onChange={e => setType(e.target.value as CompetitionType)}
              className="w-full appearance-none rounded-xl border border-white/15 bg-[#102c1d] px-4 py-3.5 pr-11 text-sm font-bold text-white outline-none focus:border-[#c9a84c]">
              <option value="quran">Qur’an Musābaqah</option>
              <option value="general">General Subject Musābaqah</option>
              <option value="quiz">Quiz Musābaqah</option>
            </select>
            <ChevronDown size={17} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-white/60" />
          </div>
          <div className="mt-4 rounded-xl border p-3" style={{ borderColor: selected.accent + "55", background: selected.accent + "10" }}>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ color: selected.accent, background: selected.accent + "20" }}>{selected.icon}</span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-white">{selected.title}</p>
                <p className="text-xs font-bold" style={{ color: selected.accent }} dir="rtl">{selected.arabic}</p>
              </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-white/60">{selected.detail}</p>
          </div>
          <MusabaqahButton variant="primary" accent={selected.accent} onClick={() => navigate(destinations[type])}>
            <Plus size={17} /> Create New
          </MusabaqahButton>
        </section>
      </MusabaqahShell>
    );
  }

  return (
    <MusabaqahCategoryHub
      title="Al-Musābaqah" arabic="المسابقة الإسلامية"
      description="Choose a competition to take part in." showHallOfFame
      options={[
        { id: "quiz", icon: <BookOpen size={25} />, title: "Quiz Musābaqah", arabic: "مسابقة الأسئلة", description: "Quizzes covering Qur’an and all Islamic and academic subjects.", action: "Join or play a quiz", path: "/live-quiz", accent: GOLD },
        { id: "quran", icon: <Mic size={25} />, title: "Qur’an Musābaqah", arabic: "مسابقة القرآن الكريم", description: "Qur’an recitation, memorisation and Qur’anic performance only.", action: "Enter Qur’an competition", path: "/student/musabaqah/quran", accent: ACCENT.quran },
        { id: "general-subject", icon: <GraduationCap size={25} />, title: "General Subject Musābaqah", arabic: "مسابقة المواد الشرعية", description: "Hadith, Fiqh, Tawheed, Seerah, Nahw and other subjects — excluding Qur’an.", action: "View subject competitions", path: "/student/musabaqah/general", accent: ACCENT.subject },
      ]}
    />
  );
}

function TrophyIcon() {
  return <span className="text-[30px] leading-none">🏆</span>;
}
