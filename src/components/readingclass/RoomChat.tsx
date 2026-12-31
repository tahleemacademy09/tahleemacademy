import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Lock, Send, Trash2, Unlock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Msg = { id: string; admin: boolean; mine: boolean; name: string; code: string | null; body: string; at: string };
type Room = { locked: boolean; admin: boolean; messages: Msg[] };

export default function RoomChat({ cohortId, code, ar, active = true, onUnreadChange }: { cohortId: string; code: string; ar: boolean; active?: boolean; onUnreadChange?: (count: number) => void }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const readAt = useRef(0);
  const initialized = useRef(false);
  const readKey = "reading-chat-read:" + cohortId + ":" + (code || "staff");

  const call = useCallback(async (extra: Record<string, unknown> = {}) => {
    const { data, error } = await (supabase as any).rpc("reading_chat", { p_cohort_id: cohortId, p_code: code, ...extra });
    if (error) { setError(error.message); return false; }
    const messages = (data?.messages ?? []) as Msg[];
    if (!initialized.current) {
      try { readAt.current = Number(localStorage.getItem(readKey) || 0); } catch { readAt.current = 0; }
      initialized.current = true;
    }
    onUnreadChange?.(active ? 0 : messages.filter((m) => !m.mine && new Date(m.at).getTime() > readAt.current).length);
    if (active && messages.length) {
      readAt.current = Math.max(readAt.current, ...messages.map((m) => new Date(m.at).getTime()));
      try { localStorage.setItem(readKey, String(readAt.current)); } catch { /* storage unavailable */ }
    }
    setRoom(data); return true;
  }, [cohortId, code, active, onUnreadChange, readKey]);

  useEffect(() => {
    void call();
    const id = setInterval(() => { if (!document.hidden) void call(); }, 5000);
    return () => clearInterval(id);
  }, [call]);

  const lastId = room?.messages[room.messages.length - 1]?.id;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [lastId]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setError("");
    if (await call({ p_body: text })) setText("");
    setBusy(false);
  };

  const closed = !!room?.locked && !room.admin;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {room?.admin && (
        <button type="button" onClick={() => void call({ p_lock: !room.locked })} className="flex min-h-9 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-emerald-900">
          {room.locked ? <><Unlock size={14} /> {ar ? "فتح المحادثة" : "Open chat"}</> : <><Lock size={14} /> {ar ? "إغلاق المحادثة" : "Close chat"}</>}
        </button>
      )}
      <div ref={list} className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {room && !room.messages.length && <p className="p-6 text-center text-sm text-gray-500">{ar ? "ابدأ بالسلام." : "Say salām to start."}</p>}
        {room?.messages.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl border px-3 py-2 ${m.mine ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-white"}`}>
              <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                <bdi>{m.name}</bdi>
                {m.admin ? <span className="rounded-full bg-amber-500 px-2 text-[10px] font-extrabold text-white">{ar ? "المشرف" : "Admin"}</span>
                  : <span dir="ltr" className="font-mono text-[10px] text-gray-500">{m.code}</span>}
                {room.admin && <button type="button" aria-label={ar ? "حذف" : "Delete message"} onClick={() => void call({ p_delete: m.id })} className="ms-1 p-1 text-rose-600"><Trash2 size={12} /></button>}
              </p>
              <p dir="auto" className="whitespace-pre-wrap break-words text-sm text-gray-800">{m.body}</p>
              <p className="text-end text-[10px] text-gray-400">{new Date(m.at).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" })}</p>
            </div>
          </div>
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      <form onSubmit={send} className="flex shrink-0 gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} disabled={closed} aria-label={ar ? "رسالة" : "Message"}
          placeholder={closed ? (ar ? "المحادثة مغلقة" : "Chat is closed") : ar ? "اكتب رسالة" : "Write a message"}
          className="min-h-11 min-w-0 flex-1 rounded-full border border-gray-300 bg-white px-4 text-base text-gray-900" />
        <button type="submit" disabled={busy || closed || !text.trim()} aria-label={ar ? "إرسال" : "Send"} className="grid h-11 w-11 place-items-center rounded-full bg-emerald-900 text-white disabled:opacity-50"><Send size={17} /></button>
      </form>
    </div>
  );
}
