import { WifiOff } from "lucide-react";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";

/** Small global indicator; it does not block access to already cached screens. */
export default function OfflineStatusBanner() {
  const { isOnline } = useNetworkStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-2 bg-amber-600 px-3 py-2 text-center text-xs font-medium text-white shadow-md"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>You're offline. Showing saved information where available.</span>
    </div>
  );
}
