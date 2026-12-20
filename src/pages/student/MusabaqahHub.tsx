import { useAuth } from "@/contexts/AuthContext";
import { BookOpen, GraduationCap, Mic } from "lucide-react";
import MusabaqahCategoryHub from "@/components/musabaqah/MusabaqahCategoryHub";

const GOLD = "#c9a84c";

export default function MusabaqahHub() {
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("teacher");

  return (
    <MusabaqahCategoryHub
      title="Al-Musābaqah"
      arabic="المسابقة الإسلامية"
      description={isStaff ? "Choose the competition you want to organise." : "Choose a competition to take part in."}
      showHallOfFame
      options={[
        {
          id: "quiz", icon: <BookOpen size={25} />, title: "Quiz Musābaqah",
          arabic: "مسابقة الأسئلة",
          description: "Quizzes covering Qur’an and all Islamic and academic subjects.",
          action: isStaff ? "Host an all-subject quiz" : "Join or play a quiz",
          path: "/live-quiz", accent: GOLD,
        },
        {
          id: "quran", icon: <Mic size={25} />, title: "Qur’an Musābaqah",
          arabic: "مسابقة القرآن الكريم",
          description: "Qur’an recitation, memorisation and Qur’anic performance only.",
          action: isStaff ? "Manage Qur’an competition" : "Enter Qur’an competition",
          path: isStaff ? "/musabaqah/quran" : "/student/musabaqah/quran", accent: "#4ade80",
        },
        {
          id: "general-subject", icon: <GraduationCap size={25} />, title: "General Subject Musābaqah",
          arabic: "مسابقة المواد الشرعية",
          description: "Hadith, Fiqh, Tawheed, Seerah, Nahw and other subjects — excluding Qur’an.",
          action: isStaff ? "Manage subject competitions" : "View subject competitions",
          path: isStaff ? "/musabaqah/general" : "/student/musabaqah/general", accent: "#60a5fa",
        },
      ]}
    />
  );
}
