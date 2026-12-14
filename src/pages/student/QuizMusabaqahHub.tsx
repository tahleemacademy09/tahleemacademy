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
      description="Choose the type of quiz or subject competition."
      backPath={hasRole("admin") ? "/admin/musabaqah" : hasRole("teacher") ? "/teacher/musabaqah" : "/student/musabaqah"}
      backLabel="Back to Musābaqah"
      options={[
        {
          id: "quran-quiz",
          icon: <BookOpen size={24} />,
          title: "Qur’an Quiz",
          arabic: "مسابقة القرآن",
          description: "Run or join live quizzes on Qur’an, Tajweed and related Qur’anic studies.",
          action: isStaff ? "Create or host a Qur’an quiz" : "Join a Qur’an quiz",
          path: "/live-quiz",
          accent: "#4ade80",
        },
        {
          id: "subject-musabaqah",
          icon: <GraduationCap size={24} />,
          title: "Subject Musābaqah",
          arabic: "مسابقة المواد",
          description: "Competitions in Hadith, Fiqh, Tawheed, Nahw, Seerah and other subjects.",
          action: isStaff ? "Manage subject competitions" : "View subject competitions",
          path: isStaff ? "/musabaqah/general" : "/student/musabaqah/general",
          accent: "#60a5fa",
        },
      ]}
    />
  );
}
