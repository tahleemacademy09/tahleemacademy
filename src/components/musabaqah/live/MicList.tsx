/*
  src/components/musabaqah/live/MicList.tsx
  Who is in the room and who may speak. Presentational only.
*/
import { Hourglass, Mic, MicOff, X } from "lucide-react";

export type MicStatus = "requested" | "allowed";
export type RoomPerson = { user_id: string; name: string };

export default function MicList({ people, mics, online, meId, isHost, onAsk, onAllow, onMute, onMuteAll, onClose }: {
  people: RoomPerson[]; mics: Record<string, MicStatus>; online: Set<string>; meId?: string | null; isHost: boolean;
  onAsk: () => void; onAllow: (userId: string) => void; onMute: (userId: string) => void; onMuteAll: () => void; onClose: () => void;
}) {
  // Requests first, then speakers, then whoever is in the room.
  const rank = (p: RoomPerson) => (mics[p.user_id] === "requested" ? 0 : mics[p.user_id] === "allowed" ? 1 : online.has(p.user_id) ? 2 : 3);
  const sorted = people.slice().sort((a, b) => rank(a) - rank(b));
  const speaking = Object.values(mics).some(s => s === "allowed");
  return (
    <div className="fixed inset-0 z-[70] flex flex-col justify-end bg-black/50" onClick={onClose}>
      <div className="flex h-[70dvh] w-full flex-col rounded-t-2xl border-t border-white/15" style={{ background: "#071a11" }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
          <p className="flex-1 text-sm font-extrabold text-white">Contestants · {people.filter(p => online.has(p.user_id)).length} here</p>
          {isHost && speaking && <button type="button" onClick={onMuteAll} className="rounded-full bg-red-600 px-3 py-1.5 text-[11px] font-extrabold text-white">Mute all</button>}
          <button type="button" aria-label="Close" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white"><X size={16} /></button>
        </div>
        <ul className="grid flex-1 content-start gap-1.5 overflow-y-auto px-3 py-3 pb-[max(env(safe-area-inset-bottom),12px)]">
          {sorted.length === 0 && <li className="py-8 text-center text-xs text-white/45">No contestants yet.</li>}
          {sorted.map(p => {
            const status = mics[p.user_id];
            const me = p.user_id === meId;
            const here = online.has(p.user_id);
            return (
              <li key={p.user_id} className="flex items-center gap-2 rounded-xl bg-white/[.05] px-3 py-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${here ? "bg-emerald-400" : "bg-white/20"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold text-white">{p.name}{me ? " (you)" : ""}</span>
                  <span className="block text-[10px]" style={{ color: status === "requested" ? "#fbbf24" : status === "allowed" ? "#4ade80" : "rgba(255,255,255,.45)" }}>
                    {status === "requested" ? (me ? "Waiting to be allowed to speak" : "Wants to speak") : status === "allowed" ? "Can speak" : here ? "In the room" : "Not here"}
                  </span>
                </span>
                {isHost ? (
                  <>
                    {status !== "allowed" && <button type="button" onClick={() => onAllow(p.user_id)} className="flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1.5 text-[11px] font-extrabold text-white"><Mic size={12} />Allow</button>}
                    {status && <button type="button" onClick={() => onMute(p.user_id)} className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white"><MicOff size={12} />{status === "allowed" ? "Mute" : "No"}</button>}
                  </>
                ) : me ? (
                  <button type="button" onClick={status ? () => onMute(p.user_id) : onAsk} className="flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-extrabold text-white" style={{ background: status === "requested" ? "#d97706" : status === "allowed" ? "#059669" : "#dc2626" }}>
                    {status === "requested" ? <><Hourglass size={12} />Cancel</> : status === "allowed" ? <><Mic size={12} />Stop</> : <><MicOff size={12} />Ask to speak</>}
                  </button>
                ) : (
                  status === "allowed" ? <Mic size={15} className="text-emerald-400" /> : <MicOff size={15} className="text-white/30" />
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
