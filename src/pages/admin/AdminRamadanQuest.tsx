import { Navigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import AdminRamadanQuestExperience from "@/components/ramadan/AdminRamadanQuestExperience";

/**
 * Independent admin-only entry for the fresh Ramadan Quest experience.
 * The existing Ramadan Programmes manager and participant routes remain unchanged.
 */
export default function AdminRamadanQuest() {
  const { loading, hasRole } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-800" />
      </div>
    );
  }

  if (!hasRole("admin")) return <Navigate to="/" replace />;

  return (
    <main className="min-h-full bg-[#071a33]">
      <AdminRamadanQuestExperience />
    </main>
  );
}
