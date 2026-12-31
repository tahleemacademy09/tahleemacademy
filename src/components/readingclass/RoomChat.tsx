import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Info, Lock, Reply, Send, Trash2, Unlock, X, Users, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Reader = { name: string; read_at: string };
type Msg = { id: string; admin: boolean; mine: boolean; name: string; code: string | null; body: string; at: string; edited_at?: string | null; read_count?: number; readers?: Reader[]; reply_to_id?: string | null; reply_name?: string | null; reply_body?: string | null };
type Participant = { id: string; user_id: string | null; name: string; code: string };
type Room = { locked: boolean; admin: boolean; current_reg_id?: string | null; messages: Msg[]; participants: Participant[] };

export default function RoomChat({ cohortId, code, ar, active = true, onUnreadChange }: { cohortId: string; code: string; ar: boolean; active?: boolean; onUnreadChange?: (count: number) => void }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [infoMessage, setInfoMessage] = useState<Msg | null>(null);
  const [presence, setPresence] = useState<Record<string, { state: "online" | "away" | "offline"; seen_at?: string }>>({});
  const [showParticipants, setShowParticipants] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readAt = useRef(0);
  const initialized = useRef(false);
  const readKey = "reading-chat-read:" + cohortId + ":" + (code || "staff");

  const call = useCallback(async (extra: Record<string, unknown> = {}) => {
    const markRead = active && !extra.p_body && !extra.p_edit && !extra.p_delete;
    const { data, error } = await (supabase as any).rpc("reading_chat", { p_cohort_id: cohortId, p_code: code, p_mark_read: markRead, ...extra });
    if (error) { setError(error.message); return false; }
    const messages = (data?.messages ?? []) as Msg[];
    if (!initialized.current) {
      try { readAt.current = Number(localStorage.getItem(readKey) || 0); } catch { readAt.current = 0; }
      initialized.current = true;
    }
    onUnreadChange?.(active ? 0 : messages.filter(m => !m.mine && new Date(m.at).getTime() > readAt.current).length);
    if (active && messages.length) {
      readAt.current = Math.max(readAt.current, ...messages.map(m => new Date(m.at).getTime()));
      try { localStorage.setItem(readKey, String(readAt.current)); } catch { /* storage unavailable */ }
    }
    setRoom(data as Room);
    setError("");
    return true;
  }, [cohortId, code, active, onUnreadChange, readKey]);

  useEffect(() => {
    void call();
    const id = setInterval(() => { if (!document.hidden) void call(); }, 5000);
    return () => clearInterval(id);
  }, [call]);

  useEffect(() => {
    const registrationId = room?.current_reg_id;
    if (!registrationId) { setPresence({}); return; }
    const channel = supabase.channel("reading-class-presence-" + cohortId, { config: { presence: { key: registrationId } } });
    const sync = () => {
      const state = channel.presenceState() as Record<string, Array<{ online?: boolean; seen_at?: string }>>;
      const next: Record<string, { state: "online" | "away" | "offline"; seen_at?: string }> = {};
      for (const participant of room?.participants ?? []) {
        const metas = state[participant.id] ?? [];
        const timestamps = metas.map(meta => meta.seen_at).filter((value): value is string => Boolean(value)).sort();
        const latest = timestamps[timestamps.length - 1];
        const fresh = !!latest && Date.now() - new Date(latest).getTime() < 45000;
        next[participant.id] = !metas.length ? { state: "offline" } : fresh && !document.hidden ? { state: "online", seen_at: latest } : { state: "away", seen_at: latest };
      }
      setPresence(next);
    };
    channel.on("presence", { event: "sync" }, sync);
    channel.on("presence", { event: "join" }, sync);
    channel.on("presence", { event: "leave" }, sync);
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const track = async () => {
      await channel.track({ registration_id: registrationId, online: !document.hidden, seen_at: new Date().toISOString() });
      sync();
    };
    channel.subscribe(async status => {
      if (status === "SUBSCRIBED") {
        await track();
        heartbeat = setInterval(() => { void track(); }, 20000);
      }
    });
    const visibility = () => { void track(); };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      if (heartbeat) clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", visibility);
      void supabase.removeChannel(channel);
    };
  }, [cohortId, room?.current_reg_id, room?.participants]);

  const lastId = room?.messages[room.messages.length - 1]?.id;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [lastId, active]);
  useEffect(() => {
    if (!box.current) return;
    box.current.style.height = "auto";
    box.current.style.height = box.current.scrollHeight + 2 + "px";
  }, [text]);

  const startHold = (id: string) => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = setTimeout(() => setMenuId(id), 550);
  };
  const stopHold = () => { if (hold.current) clearTimeout(hold.current); hold.current = null; };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const ok = editing ? await call({ p_body: text, p_edit: editing.id }) : await call({ p_body: text, p_reply_to: reply?.id ?? null });
    if (ok) { setText(""); setReply(null); setEditing(null); }
    setBusy(false);
  };
  const remove = async (id: string) => { setDeleteId(null); setMenuId(null); await call({ p_delete: id }); };
  const closed = !!room?.locked && !room.admin;
  const participants = room?.participants ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2" onClick={() => setMenuId(null)}>
      <div className="flex shrink-0 items-center justify-between gap-2">
        <button type="button" onClick={() => setShowParticipants(v => !v)} className="flex min-h-9 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-gray-700">
          <Users size={14}/>{participants.length} {ar ? "مشاركًا" : "class members"}
          <span className="text-emerald-700">· {participants.filter(p => presence[p.id]?.state === "online").length} {ar ? "متصل" : "online"}</span>
        </button>
        <div className="flex items-center gap-2">
          {room?.admin && <button type="button" onClick={() => void call({ p_lock: !room.locked })} className="flex h-9 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-emerald-900">
            {room.locked ? <><Unlock size={14}/>{ar ? "فتح" : "Open"}</> : <><Lock size={14}/>{ar ? "إغلاق" : "Close"}</>}
          </button>}
          <button type="button" onClick={() => { setInfoOpen(v => !v); setInfoMessage(null); }} aria-label={ar ? "معلومات قراءة الرسائل" : "Message read information"} className="grid h-9 w-9 place-items-center rounded-full border border-gray-200 bg-white text-gray-600"><Info size={18}/></button>
        </div>
      </div>
      {showParticipants && <section className="shrink-0 rounded-xl border border-gray-200 bg-white p-2">
        <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-gray-500"><span>{ar ? "حالة المشاركين" : "PARTICIPANT STATUS"}</span><span>{participants.length}</span></div>
        <div className="max-h-36 space-y-1 overflow-y-auto">
          {[...participants].sort((a,b) => ({online:0,away:1,offline:2}[presence[a.id]?.state ?? "offline"] - ({online:0,away:1,offline:2}[presence[b.id]?.state ?? "offline"]))).map(p => {
            const status = presence[p.id]?.state ?? "offline";
            return <div key={p.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5">
              <span className={"h-2 w-2 shrink-0 rounded-full " + (status === "online" ? "bg-emerald-500" : status === "away" ? "bg-amber-700" : "bg-gray-400")}/>
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-700">{p.name}</span>
              <span className={"text-[10px] font-bold " + (status === "online" ? "text-emerald-700" : status === "away" ? "text-amber-800" : "text-gray-400")}>{status === "online" ? (ar ? "متصل" : "Online") : status === "away" ? (ar ? "بعيد" : "Away") : (ar ? "غير متصل" : "Offline")}</span>
            </div>;
          })}
        </div>
      </section>}

      {infoOpen && <section className="shrink-0 rounded-2xl border border-emerald-100 bg-white p-3 shadow-sm">
        <div className="mb-2 flex items-center justify-between gap-2"><b className="text-sm text-emerald-950">{infoMessage ? (ar ? "من قرأ الرسالة" : "Message readers") : (ar ? "اختر رسالة لمعرفة من قرأها" : "Select a message to see who read it")}</b><button type="button" onClick={() => { setInfoOpen(false); setInfoMessage(null); }}><X size={15}/></button></div>
        {infoMessage ? <><p className="mb-2 line-clamp-2 text-xs text-gray-600">{infoMessage.body}</p><p className="mb-2 text-xs font-bold text-emerald-800">{infoMessage.read_count ?? 0} {ar ? "قرأوا الرسالة" : "read the message"}</p><div className="max-h-32 space-y-1 overflow-y-auto">{(infoMessage.readers ?? []).map((r,i) => <div key={i} className="flex justify-between text-xs text-gray-600"><span>{r.name}</span><span>{new Date(r.read_at).toLocaleTimeString("en-NG",{hour:"numeric",minute:"2-digit"})}</span></div>)}</div></> : <div className="max-h-32 space-y-1 overflow-y-auto">{(room?.messages ?? []).filter(m => m.mine).map(m => <button key={m.id} type="button" onClick={() => setInfoMessage(m)} className="flex w-full justify-between gap-2 rounded-lg px-2 py-1 text-start text-xs hover:bg-emerald-50"><span className="min-w-0 truncate">{m.body}</span><b className="shrink-0 text-emerald-800">{m.read_count ?? 0} ✓</b></button>)}</div>}
      </section>}

      <div ref={list} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-0.5">
        {room && !room.messages.length && <p className="p-6 text-center text-sm text-gray-500">{ar ? "ابدأ بالسلام." : "Say salām to start."}</p>}
        {room?.messages.map(m => <div key={m.id} className={"flex " + (m.mine ? "justify-end" : "justify-start")}>
          <div className={"relative max-w-[88%] rounded-2xl border px-3 py-2 " + (m.mine ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-white")}
            onContextMenu={e => { e.preventDefault(); setMenuId(m.id); }}
            onTouchStart={() => startHold(m.id)} onTouchEnd={stopHold} onTouchMove={stopHold}
            onMouseDown={() => startHold(m.id)} onMouseUp={stopHold} onMouseLeave={stopHold}
            onClick={e => e.stopPropagation()}>
            <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-emerald-900"><bdi>{m.name}</bdi>{m.admin ? <span className="rounded-full bg-amber-500 px-2 text-[10px] font-extrabold text-white">{ar ? "المشرف" : "Admin"}</span> : <span dir="ltr" className="font-mono text-[10px] text-gray-500">{m.code}</span>}</p>
            {m.reply_body && <div className="mb-1 mt-1 rounded-lg border-s-2 border-emerald-500 bg-black/5 px-2 py-1 text-[11px] text-gray-600"><b>{m.reply_name || (ar ? "رسالة مقتبسة" : "Replied message")}</b><p className="line-clamp-2">{m.reply_body}</p></div>}
            <p dir="auto" className="whitespace-pre-wrap break-words text-sm text-gray-800">{m.body}{m.edited_at && <small className="ms-1 text-[10px] text-gray-400">({ar ? "تم التعديل" : "edited"})</small>}</p>
            <div className="mt-1 flex items-center justify-between gap-3"><p className="text-[10px] text-gray-400">{new Date(m.at).toLocaleTimeString("en-NG",{hour:"numeric",minute:"2-digit"})}</p>{m.mine && <button type="button" onClick={() => { setInfoMessage(m); setInfoOpen(true); }} className="text-[10px] font-semibold text-emerald-700">{m.read_count ?? 0} ✓</button>}</div>
            {menuId === m.id && <div className="absolute bottom-full z-20 mb-1 flex flex-wrap gap-1 rounded-xl border border-gray-200 bg-white p-1.5 shadow-lg" onClick={e => e.stopPropagation()}>
              <button type="button" onClick={() => { setReply(m); setEditing(null); setText(""); setMenuId(null); }} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs"><Reply size={13}/>{ar ? "رد" : "Reply"}</button>
              {m.mine && <button type="button" onClick={() => { setEditing(m); setReply(null); setText(m.body); setMenuId(null); box.current?.focus(); }} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs"><Pencil size={13}/>{ar ? "تعديل" : "Edit"}</button>}
              {(m.mine || room.admin) && <button type="button" onClick={() => { setDeleteId(m.id); setMenuId(null); }} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-rose-700"><Trash2 size={13}/>{ar ? "حذف" : "Delete"}</button>}
              {m.mine && <button type="button" onClick={() => { setInfoMessage(m); setInfoOpen(true); setMenuId(null); }} className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-emerald-800"><Info size={13}/>{ar ? "معلومات" : "Info"}</button>}
            </div>}
            {deleteId === m.id && <div onClick={e => e.stopPropagation()} className="mt-2 flex items-center justify-end gap-2 rounded-lg bg-rose-50 p-2 text-xs"><span className="me-auto text-rose-800">{ar ? "حذف هذه الرسالة؟" : "Delete this message?"}</span><button type="button" onClick={() => setDeleteId(null)} className="font-semibold text-gray-600">{ar ? "إلغاء" : "Cancel"}</button><button type="button" onClick={() => void remove(m.id)} className="font-extrabold text-rose-700">{ar ? "حذف" : "Delete"}</button></div>}
          </div>
        </div>)}
      </div>

      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      {(reply || editing) && <div className="flex shrink-0 items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs"><span className="text-emerald-800">{editing ? <Pencil size={14}/> : <Reply size={14}/>}</span><div className="min-w-0 flex-1"><b>{editing ? (ar ? "تعديل الرسالة" : "Editing message") : (ar ? "الرد على " : "Replying to ") + reply?.name}</b><p className="truncate text-gray-600">{editing?.body ?? reply?.body}</p></div><button type="button" onClick={() => { setReply(null); setEditing(null); setText(""); }} aria-label="Cancel"><X size={15}/></button></div>}
      <form onSubmit={send} className="flex shrink-0 items-end gap-2">
        <textarea ref={box} rows={1} dir="auto" value={text} onChange={e => setText(e.target.value)} maxLength={500} disabled={closed} aria-label={ar ? "رسالة" : "Message"} placeholder={closed ? (ar ? "المحادثة مغلقة" : "Chat is closed") : editing ? (ar ? "عدّل رسالتك" : "Edit your message") : ar ? "اكتب رسالة" : "Write a message"} className="max-h-32 min-h-11 min-w-0 flex-1 resize-none overflow-y-auto rounded-3xl border border-gray-300 bg-white px-4 py-2.5 text-base leading-6 text-gray-900"/>
        <button type="submit" disabled={busy || closed || !text.trim()} aria-label={ar ? "إرسال" : "Send"} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-900 text-white disabled:opacity-50"><Send size={17}/></button>
      </form>
    </div>
  );
}
