import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Info, Lock, Reply, Send, Trash2, Unlock, X, Users, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Msg = { id: string; admin: boolean; mine: boolean; name: string; code: string | null; body: string; at: string; edited_at?: string | null; read_count?: number; readers?: {name:string;read_at:string}[]; reply_to_id?: string | null; reply_name?: string | null; reply_body?: string | null };
type Participant = { id: string; user_id: string | null; name: string; code: string };
type Room = { locked: boolean; admin: boolean; current_reg_id?: string | null; messages: Msg[]; participants: Participant[] };

export default function RoomChat({ cohortId, code, ar, active = true, onUnreadChange }: { cohortId: string; code: string; ar: boolean; active?: boolean; onUnreadChange?: (count: number) => void }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<Msg | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [messageInfo, setMessageInfo] = useState<Msg | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);\n  const [editing, setEditing] = useState<Msg | null>(null);\n  const [menuId, setMenuId] = useState<string | null>(null);\n  const [infoMessage, setInfoMessage] = useState<Msg | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [onlineIds, setOnlineIds] = useState<string[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const touchStart = useRef<number | null>(null);
  const readAt = useRef(0);
  const initialized = useRef(false);
  const readKey = "reading-chat-read:" + cohortId + ":" + (code || "staff");

  const call = useCallback(async (extra: Record<string, unknown> = {}) => {
    const { data, error } = await (supabase as any).rpc("reading_chat", { p_cohort_id: cohortId, p_code: code, p_mark_read: active && !extra.p_body && !extra.p_edit && !extra.p_delete, ...extra });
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
    setRoom(data as Room);
    return true;
  }, [cohortId, code, active, onUnreadChange, readKey]);

  useEffect(() => {
    void call();
    const id = setInterval(() => { if (!document.hidden) void call(); }, 5000);
    return () => clearInterval(id);
  }, [call]);

  // Ramadan students use programme access codes rather than Supabase Auth.
  // Use the verified registration UUID returned by reading_chat as the Realtime
  // Presence key, so every approved Ramadan student can appear online.
  useEffect(() => {
    const registrationId = room?.current_reg_id;
    if (!registrationId) {
      setOnlineIds([]);
      return;
    }
    const key = registrationId;
    const channel = supabase.channel("reading-class-presence-" + cohortId, { config: { presence: { key } } });
    channel.on("presence", { event: "sync" }, () => {
      setOnlineIds(Object.keys(channel.presenceState()));
    });
    channel.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await channel.track({ registration_id: registrationId, online: true, seen_at: new Date().toISOString() });
      }
    });
    return () => { void supabase.removeChannel(channel); };
  }, [cohortId, room?.current_reg_id]);

  const lastId = room?.messages[room.messages.length - 1]?.id;
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [lastId, active]);

  // Grow the message box with the text, like WhatsApp; it scrolls once it reaches max height.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + 2 + "px";
  }, [text]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true); setError("");
    const ok = await call({ p_body: text, p_reply_to: reply?.id ?? null });
    if (ok) { setText(""); setReply(null); }
    setBusy(false);
  };

  const remove = async (id: string) => {
    setDeleteId(null);
    await call({ p_delete: id });
  };
  const closed = !!room?.locked && !room.admin;\n  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);\n  const startHold = (id: string) => { if (longPress.current) clearTimeout(longPress.current); longPress.current = setTimeout(() => setMenuId(id), 550); };\n  const stopHold = () => { if (longPress.current) clearTimeout(longPress.current); longPress.current = null; };\n  const remove = async (id: string) => { setDeleteId(null); setMenuId(null); await call({ p_delete: id }); };
  const participants = room?.participants ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 items-center justify-between gap-2">
        {room?.admin ? (
          <button type="button" onClick={() => void call({ p_lock: !room.locked })} className="flex min-h-9 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-emerald-900">
            {room.locked ? <><Unlock size={14} /> {ar ? "فتح المحادثة" : "Open chat"}</> : <><Lock size={14} /> {ar ? "إغلاق المحادثة" : "Close chat"}</>}
          </button>
        ) : <span className="text-xs font-semibold text-gray-500">{participants.length} {ar ? "مشاركًا" : "class members"}</span>}
        <button type="button" onClick={() => { const own = [...(room?.messages ?? [])].reverse().find((m) => m.mine); if (own) setMessageInfo(own); else setInfoOpen((v) => !v); }} aria-label={ar ? "معلومات قراءة الرسالة الأخيرة" : "Read info for your latest message"} className={"grid h-9 w-9 place-items-center rounded-full border " + (infoOpen ? "border-emerald-800 bg-emerald-50 text-emerald-900" : "border-gray-200 bg-white text-gray-600")}>
          {infoOpen ? <X size={17} /> : <Info size={18} />}
        </button>
      </div>

      {messageInfo && (\n        <section className="shrink-0 rounded-2xl border border-emerald-100 bg-white p-3 shadow-sm">\n          <div className="mb-2 flex items-center justify-between gap-2 text-sm font-extrabold text-emerald-950"><span className="flex items-center gap-2"><Eye size={16}/>{ar ? "معلومات الرسالة" : "Message info"}</span><button type="button" onClick={() => setMessageInfo(null)} aria-label="Close"><X size={15}/></button></div>\n          <p className="mb-2 line-clamp-2 text-xs text-gray-600">{messageInfo.body}</p>\n          <p className="mb-2 text-xs font-bold text-emerald-800">{messageInfo.read_count ?? 0} / {Math.max(0, participants.length - 1)} {ar ? "قرأوا الرسالة" : "read the message"}</p>\n          <div className="max-h-36 space-y-1 overflow-y-auto">{(messageInfo.readers ?? []).map((r, i) => <div key={i} className="flex justify-between gap-2 text-xs"><span>{r.name}</span><span className="text-gray-400">{new Date(r.read_at).toLocaleTimeString("en-NG",{hour:"numeric",minute:"2-digit"})}</span></div>)}</div>\n        </section>\n      )}\n\n      {infoOpen && (
        <section className="shrink-0 rounded-2xl border border-emerald-100 bg-white p-3 shadow-sm">
          <div className="mb-2 flex items-center gap-2 text-sm font-extrabold text-emerald-950"><Users size={16} />{infoMessage ? (ar ? "من قرأ الرسالة" : "Message readers") : (ar ? "اختر رسالة لمعرفة من قرأها" : "Choose a message to see who read it")}</div>{infoMessage ? <><p className="mb-2 text-xs text-gray-600">{infoMessage.body}</p><b className="text-xs text-emerald-800">{infoMessage.read_count ?? 0} {ar ? "قرأوا الرسالة" : "read"}</b>{(infoMessage.readers ?? []).map((r,i) => <p key={i} className="text-xs text-gray-600">{r.name}</p>)}</> : <div className="mb-2 max-h-24 overflow-y-auto">{(room?.messages ?? []).filter(m=>m.mine).map(m=><button key={m.id} type="button" onClick={()=>setInfoMessage(m)} className="block w-full truncate py-1 text-left text-xs">{m.body} · {m.read_count ?? 0} ✓</button>)}</div>}
          <div className="max-h-44 space-y-2 overflow-y-auto">
            {participants.map((p) => {
              const online = onlineIds.includes(p.id);
              return <div key={p.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-semibold text-gray-800">{p.name}<small className="ms-2 text-[10px] font-normal text-gray-400">{p.code}</small></span>
                <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-gray-500"><i className={"h-2.5 w-2.5 rounded-full " + (online ? "bg-emerald-500" : "bg-gray-400")} />{online ? (ar ? "متصل" : "Online") : (ar ? "غير متصل" : "Offline")}</span>
              </div>;
            })}
            {!participants.length && <p className="py-3 text-center text-xs text-gray-500">{ar ? "لا يوجد مسجلون مؤكدون بعد." : "No confirmed class members yet."}</p>}
          </div>
        </section>
      )}

      <div ref={list} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-0.5">
        {room && !room.messages.length && <p className="p-6 text-center text-sm text-gray-500">{ar ? "ابدأ بالسلام." : "Say salām to start."}</p>}
        {room?.messages.map((m) => (
          <div key={m.id} className={"flex " + (m.mine ? "justify-end" : "justify-start")}>
            <div
              className={"max-w-[88%] rounded-2xl border px-3 py-2 transition-transform " + (m.mine ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-white")}
              onTouchStart={(e) => { touchStart.current = e.touches[0]?.clientX ?? null; }}
              onTouchEnd={(e) => {
                const end = e.changedTouches[0]?.clientX;
                if (m.mine && touchStart.current !== null && end !== undefined && touchStart.current - end > 55) setDeleteId(m.id);
                touchStart.current = null;
              }}
            >
              <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-emerald-900">
                <bdi>{m.name}</bdi>
                {m.admin ? <span className="rounded-full bg-amber-500 px-2 text-[10px] font-extrabold text-white">{ar ? "المشرف" : "Admin"}</span>
                  : <span dir="ltr" className="font-mono text-[10px] text-gray-500">{m.code}</span>}
              </p>
              {m.reply_body && <div className="mb-1 mt-1 rounded-lg border-s-2 border-emerald-500 bg-black/5 px-2 py-1 text-[11px] text-gray-600"><b>{m.reply_name || (ar ? "رسالة مقتبسة" : "Replied message")}</b><p className="line-clamp-2">{m.reply_body}</p></div>}
              {editId === m.id ? <div className="mt-1 space-y-2"><textarea value={editText} onChange={(e) => setEditText(e.target.value)} maxLength={500} dir="auto" className="w-full rounded-lg border border-emerald-300 bg-white p-2 text-sm text-gray-900"/><div className="flex justify-end gap-3"><button type="button" onClick={() => {setEditId(null);setEditText("");}} className="text-xs text-gray-500">{ar ? "إلغاء" : "Cancel"}</button><button type="button" disabled={busy || !editText.trim()} onClick={() => void saveEdit(m.id)} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800"><Check size={13}/>{ar ? "حفظ" : "Save"}</button></div></div> : <p dir="auto" className="whitespace-pre-wrap break-words text-sm text-gray-800">{m.body}{m.edited_at && <small className="ms-1 text-[10px] text-gray-400">({ar ? "تم التعديل" : "edited"})</small>}</p>}
              <div className="mt-1 flex items-center justify-between gap-3">
                <p className="text-[10px] text-gray-400">{new Date(m.at).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" })}</p>
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setReply(m)} aria-label={ar ? "رد" : "Reply"} className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800"><Reply size={13} />{ar ? "رد" : "Reply"}</button>
                  {(m.mine || room.admin) && <button type="button" onClick={() => setDeleteId(m.id)} aria-label={ar ? "حذف الرسالة" : "Delete message"} className="p-1 text-rose-600"><Trash2 size={13} /></button>}
                </div>
              </div>
              {menuId === m.id && <div className="absolute bottom-full z-20 mb-1 flex gap-1 rounded-xl border bg-white p-1.5 shadow-lg" onClick={(e)=>e.stopPropagation()}><button type="button" onClick={()=>{setReply(m);setEditing(null);setText("");setMenuId(null);}} className="rounded-lg px-2 py-1 text-xs"><Reply size={13}/>{ar?"رد":"Reply"}</button>{m.mine && <button type="button" onClick={()=>{setEditing(m);setReply(null);setText(m.body);setMenuId(null);}} className="rounded-lg px-2 py-1 text-xs"><Pencil size={13}/>{ar?"تعديل":"Edit"}</button>}{m.mine && <button type="button" onClick={()=>{setDeleteId(m.id);setMenuId(null);}} className="rounded-lg px-2 py-1 text-xs text-rose-700"><Trash2 size={13}/>{ar?"حذف":"Delete"}</button>}{m.mine && <button type="button" onClick={()=>{setInfoMessage(m);setInfoOpen(true);setMenuId(null);}} className="rounded-lg px-2 py-1 text-xs"><Info size={13}/>{ar?"معلومات":"Info"}</button>}</div>}\n              {actionId === m.id && <div className="mt-2 flex flex-wrap items-center justify-end gap-3 rounded-lg border border-gray-200 bg-white p-2 text-xs shadow-sm"><button type="button" onClick={() => {setReply(m);setActionId(null);}} className="inline-flex items-center gap-1 font-bold text-emerald-800"><Reply size={13}/>{ar ? "رد" : "Reply"}</button>{m.mine && <button type="button" onClick={() => {setEditId(m.id);setEditText(m.body);setActionId(null);}} className="inline-flex items-center gap-1 font-bold text-gray-700"><Pencil size={13}/>{ar ? "تعديل" : "Edit"}</button>}<button type="button" onClick={() => {setActionId(null);setMessageInfo(m);}} className="inline-flex items-center gap-1 font-bold text-gray-700"><Info size={13}/>{ar ? "معلومات" : "Info"}</button>{(m.mine || room.admin) && <button type="button" onClick={() => {setActionId(null);setDeleteId(m.id);}} className="inline-flex items-center gap-1 font-bold text-rose-700"><Trash2 size={13}/>{ar ? "حذف" : "Delete"}</button>}<button type="button" onClick={() => setActionId(null)} className="text-gray-400"><X size={13}/></button></div>}\n              {deleteId === m.id && <div className="mt-2 flex items-center justify-end gap-2 rounded-lg bg-rose-50 p-2 text-xs"><span className="me-auto text-rose-800">{ar ? "حذف هذه الرسالة؟" : "Delete this message?"}</span><button type="button" onClick={() => setDeleteId(null)} className="font-semibold text-gray-600">{ar ? "إلغاء" : "Cancel"}</button><button type="button" onClick={() => void remove(m.id)} className="font-extrabold text-rose-700">{ar ? "حذف" : "Delete"}</button></div>}
            </div>
          </div>
        ))}
      </div>
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      {(reply || editing) && <div className="flex shrink-0 items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3 py-2 text-xs"><Reply size={14} className="text-emerald-800" /><div className="min-w-0 flex-1"><b>{editing ? (ar ? "تعديل الرسالة" : "Editing message") : (ar ? "الرد على" : "Replying to") + " " + reply?.name}</b><p className="truncate text-gray-600">{editing?.body ?? reply?.body}</p></div><button type="button" onClick={() => {setReply(null);setEditing(null);setText("");}} aria-label="Cancel"><X size={15} /></button></div>}
      <form onSubmit={send} className="flex shrink-0 items-end gap-2">
        <textarea ref={box} rows={1} dir="auto" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} disabled={closed} aria-label={ar ? "رسالة" : "Message"}
          placeholder={closed ? (ar ? "المحادثة مغلقة" : "Chat is closed") : editing ? (ar ? "عدّل رسالتك" : "Edit your message") : ar ? "اكتب رسالة" : "Write a message"}
          className="max-h-32 min-h-11 min-w-0 flex-1 resize-none overflow-y-auto rounded-3xl border border-gray-300 bg-white px-4 py-2.5 text-base leading-6 text-gray-900" />
        <button type="submit" disabled={busy || closed || !text.trim()} aria-label={ar ? "إرسال" : "Send"} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-900 text-white disabled:opacity-50"><Send size={17} /></button>
      </form>
    </div>
  );
}
