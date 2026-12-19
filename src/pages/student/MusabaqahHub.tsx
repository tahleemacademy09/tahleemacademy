import { useAuth } from "@/contexts/AuthContext";
import { Mic, Trophy } from "lucide-react";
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
          id: "quran",
          icon: <Mic size={25} />,
          title: "Qur’an Musābaqah",
          arabic: "مسابقة القرآن الكريم",
          description: "Qur’an recitation competition — same live room, judging and stages as every subject.",
          action: isStaff ? "Manage Qur’an competition" : "View Qur’an competition",
          path: isStaff ? "/musabaqah/general" : "/student/musabaqah/general",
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
