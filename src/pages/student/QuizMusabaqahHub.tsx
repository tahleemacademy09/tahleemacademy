import { useAuth } from "@/contexts/AuthContext";
import { BookOpen, GraduationCap } from "lucide-react";
import MusabaqahCategoryHub from "@/components/musabaqah/MusabaqahCategoryHub";

export default function QuizMusabaqahHub() {
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("teacher");

  return (
    <MusabaqahCategoryHub
      title="Quiz Musābaqah"
      arabic="مسابقة الأسئلة"
      description="Choose the knowledge area for your competition."
      backPath="/musabaqah"
      backLabel="Back to Musābaqah"
      options={[
        {
          id: "quran-quiz",
          icon: <BookOpen size={24} />,
          title: "Qur’an Quiz",
          arabic: "مسابقة القرآن",
          description: "Questions on Qur’an, Tajweed, meanings and Qur’anic studies.",
          action: isStaff ? "Create or host a Qur’an quiz" : "Join a Qur’an quiz",
          path: "/live-quiz",
          accent: "#4ade80",
        },
        {
          id: "subject-musabaqah",
          icon: <GraduationCap size={24} />,
          title: "Subject Musābaqah",
          arabic: "مسابقة المواد",
          description: "Hadith, Fiqh, Tawheed, Aqeedah, Nahw, Seerah and other subjects.",
          action: isStaff ? "Manage subject competitions" : "View subject competitions",
          path: isStaff ? "/musabaqah/general" : "/student/musabaqah/general",
          accent: "#60a5fa",
        },
      ]}
    />
  );
}
