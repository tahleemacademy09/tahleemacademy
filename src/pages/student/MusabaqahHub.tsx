import { useAuth } from "@/contexts/AuthContext";
import { Mic, Trophy, CalendarDays } from "lucide-react";
import MusabaqahCategoryHub from "@/components/musabaqah/MusabaqahCategoryHub";

const GOLD = "#c9a84c";

export default function MusabaqahHub() {
  const { hasRole } = useAuth();
  const isStaff = hasRole("admin") || hasRole("teacher");

  return (
    <MusabaqahCategoryHub
      title="Al-Musābaqah"
      arabic="المسابقة الإسلامية"
      description={isStaff ? "Choose a competition to organise." : "Choose a competition to take part in."}
      showHallOfFame
      options={[
        {
          id: "monthly",
          icon: <CalendarDays size={25} />,
          title: "Monthly Musābaqah",
          arabic: "المسابقة الشهرية",
          description: "Monthly Qur’an and Hadith competition with class preliminaries, qualifiers and a grand final.",
          action: isStaff ? "Manage monthly competition" : "Register and follow fixtures",
          path: "/musabaqah/monthly",
          accent: "#34d399",
        },
        {
          id: "quran",
          icon: <Mic size={25} />,
          title: "Qur’an Musābaqah",
          arabic: "مسابقة القرآن الكريم",
          description: "Qur’an recitation competition with live judging, stages and scores.",
          action: isStaff ? "Manage Qur’an competition" : "View Qur’an competition",
          path: "/musabaqah/recitation",
          accent: "#4ade80",
        },
        {
          id: "quiz",
          icon: <Trophy size={25} />,
          title: "Quiz Musābaqah",
          arabic: "مسابقة الأسئلة",
          description: "Open Qur’an quizzes and competitions in other Islamic and academic subjects.",
          action: "Choose a quiz category",
          path: "/musabaqah/quiz",
          accent: GOLD,
        },
      ]}
    />
  );
}
