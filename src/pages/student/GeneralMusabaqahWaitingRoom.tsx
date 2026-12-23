/*
  src/pages/student/GeneralMusabaqahWaitingRoom.tsx
  The live room now does the waiting itself (who is on stage, your turn, the number tiles),
  so old links to the waiting room go straight there.
*/
import { Navigate, useParams } from "react-router-dom";

export default function GeneralMusabaqahWaitingRoom() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/musabaqah/general/${id}/exam`} replace />;
}
