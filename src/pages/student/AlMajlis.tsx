import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Search, Plus, Users, MessageCircle, Send, Paperclip, X, Pencil, Trash2, Reply, Loader2, UserRound, Check } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import CreateChannelDialog from "@/components/majlis/CreateChannelDialog";
import type { ChatChannel, ChatMessage, UserProfile } from "@/components/majlis/types";

type MajlisProps = { adminMode?: boolean; onBroadcast?: () => void; onCreateChannel?: () => void };
type MajlisMessage = ChatMessage & { reply_to_id?: string | null; reply_preview?: string | null };

const MajlisMedia: React.FC<{ path: string; image?: boolean }> = ({ path, image = false }) => {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    const resolve = async () => {
      if (path.startsWith("http")) { if (alive) setUrl(path); return; }
      if (!path.startsWith("majlis/")) {
        const { data } = supabase.storage.from("majlis-media").getPublicUrl(path);
        if (alive) setUrl(data.publicUrl);
        return;
      }
      const parts = path.split("/");
      const { data, error } = await supabase.functions.invoke("majlis-media-url", { body: { action: "read-url", channelId: parts[1], path, expiresIn: 3600 } });
      if (alive && !error && data?.url) setUrl(data.url);
    };
    void resolve();
    return () => { alive = false; };
  }, [path]);
  if (!url) return <div className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">Loading attachment…</div>;
  return image ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Shared image" className="mb-2 max-h-64 rounded-lg object-contain"/></a> : <a href={url} target="_blank" rel="noreferrer" className="text-sm text-primary underline">{path.split("/").pop() || "Open attachment"}</a>;
};

const AlMajlis: React.FC<MajlisProps> = ({ adminMode = false }) => {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const canModerate = adminMode || hasRole?.("admin") || hasRole?.("teacher") || hasRole?.("super_admin");
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [profiles, setProfiles] = useState<Record<string, UserProfile>>({});
  const [messages, setMessages] = useState<MajlisMessage[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [people, setPeople] = useState<UserProfile[]>([]);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [newDialog, setNewDialog] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [mobileChat, setMobileChat] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const active = channels.find(c => c.id === activeId) || null;
  const titleFor = useCallback((ch: ChatChannel) => {
    const partner = (ch as any).dm_partner_id;
    return ch.type === "dm" || ch.type === "direct"
      ? profiles[partner]?.full_name || (ch as any).dm_partner_name || ch.name || "Private conversation"
      : ch.name || ch.name_ar || "Group conversation";
  }, [profiles]);

  const loadChannels = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    const { data: memberships, error: memberError } = await supabase.from("chat_members" as any).select("channel_id").eq("user_id", user.id);
    if (memberError) {
      toast({ title: "Couldn't load conversations", description: memberError.message, variant: "destructive" });
      setLoading(false); return;
    }
    const ids = [...new Set((memberships || []).map((m: any) => m.channel_id).filter(Boolean))];
    if (!ids.length) { setChannels([]); setLoading(false); return; }
    const { data, error } = await supabase.from("chat_channels" as any).select("*").in("id", ids).order("last_message_at", { ascending: false, nullsFirst: false });
    if (error) toast({ title: "Couldn't load conversations", description: error.message, variant: "destructive" });
    const rows = (data || []) as unknown as ChatChannel[];
    const direct = rows.filter(c => c.type === "dm" || c.type === "direct");
    const enriched = await Promise.all(direct.map(async ch => {
      const { data: members } = await supabase.from("chat_members" as any).select("user_id").eq("channel_id", ch.id);
      const partnerId = (members || []).find((m: any) => m.user_id !== user.id)?.user_id;
      return { ...ch, dm_partner_id: partnerId } as any;
    }));
    const map: Record<string, UserProfile> = {};
    const partnerIds = enriched.map(c => c.dm_partner_id).filter(Boolean);
    if (partnerIds.length) {
      const { data: ps } = await supabase.rpc("majlis_profiles" as any, { p_ids: partnerIds });
      (ps || []).forEach((p: UserProfile) => { map[p.user_id] = p; });
    }
    setProfiles(p => ({ ...p, ...map }));
    const merged = rows.map(c => enriched.find(e => e.id === c.id) || c);
    setChannels(merged as ChatChannel[]);
    if (!activeId && merged.length) setActiveId(merged[0].id);
    setLoading(false);
  }, [user?.id, activeId, toast]);

  useEffect(() => { void loadChannels(); }, [user?.id]);

  useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase.from("chat_messages").select("*").eq("channel_id", activeId).order("created_at", { ascending: true }).limit(100);
      if (!cancelled) {
        if (error) toast({ title: "Couldn't load messages", description: error.message, variant: "destructive" });
        setMessages((data || []) as MajlisMessage[]);
        const ids = [...new Set((data || []).map((m: any) => m.user_id).filter((id: string) => id !== user?.id))];
        if (ids.length) {
          const { data: ps } = await supabase.rpc("majlis_profiles" as any, { p_ids: ids });
          if (!cancelled && ps) setProfiles(p => ({ ...p, ...Object.fromEntries((ps as UserProfile[]).map(x => [x.user_id, x])) }));
        }
        void supabase.rpc("majlis_mark_seen" as any, { p_channel: activeId });
      }
    };
    void load();
    const channel = supabase.channel("al-majlis-" + activeId)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages", filter: "channel_id=eq." + activeId }, payload => {
        if (payload.eventType === "INSERT") setMessages(prev => prev.some(m => m.id === (payload.new as any).id) ? prev : [...prev, payload.new as MajlisMessage]);
        if (payload.eventType === "UPDATE") setMessages(prev => prev.map(m => m.id === (payload.new as any).id ? payload.new as ChatMessage : m));
        if (payload.eventType === "DELETE") setMessages(prev => prev.filter(m => m.id !== (payload.old as any).id));
      }).subscribe();
    return () => { cancelled = true; void supabase.removeChannel(channel); };
  }, [activeId, user?.id, toast]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length, activeId]);

  const openPeople = async () => {
    setPeopleOpen(true); setPeopleQuery("");
    const { data, error } = await supabase.from("profiles").select("user_id,full_name,full_name_ar,avatar_url,level,email").neq("user_id", user?.id || "").limit(300);
    if (error) toast({ title: "Couldn't load people", description: error.message, variant: "destructive" });
    setPeople((data || []) as UserProfile[]);
  };

  const startDirect = async (person: UserProfile) => {
    if (!user) return;
    const { data, error } = await supabase.rpc("majlis_open_dm" as any, { p_partner: person.user_id });
    if (error || !data) { toast({ title: "Couldn't start conversation", description: error?.message || "Please try again.", variant: "destructive" }); return; }
    const id = data as string;
    setProfiles(p => ({ ...p, [person.user_id]: person }));
    setPeopleOpen(false); setActiveId(id); setMobileChat(true);
    await loadChannels();
    setActiveId(id);
  };

  const sendText = async () => {
    if (!user || !activeId || !draft.trim() || sending) return;
    const value = draft.trim(); setSending(true);
    if (editing) {
      const { error } = await supabase.from("chat_messages").update({ text: value }).eq("id", editing.id).eq("user_id", user.id);
      if (error) toast({ title: "Message wasn't updated", description: error.message, variant: "destructive" });
      else setMessages(prev => prev.map(m => m.id === editing.id ? { ...m, text: value } : m));
      setEditing(null);
    } else {
      const payload: any = { channel_id: activeId, class_level_id: activeId, user_id: user.id, content_type: "text", text: value };
      if (replyTo) { payload.reply_to_id = replyTo.id; payload.reply_preview = (replyTo.text || "").slice(0, 120); }
      const { data, error } = await supabase.from("chat_messages").insert(payload).select().single();
      if (error) toast({ title: "Message wasn't sent", description: error.message, variant: "destructive" });
      else {
        setMessages(prev => prev.some(m => m.id === (data as any).id) ? prev : [...prev, data as MajlisMessage]);
        await supabase.from("chat_channels" as any).update({ last_message: value.slice(0, 120), last_message_at: new Date().toISOString() }).eq("id", activeId);
        setChannels(prev => prev.map(c => c.id === activeId ? { ...c, last_message: value.slice(0, 120), last_message_at: new Date().toISOString() } : c));
      }
      setReplyTo(null);
    }
    setDraft(""); setSending(false);
  };

  const uploadFile = async (file: File) => {
    if (!user || !activeId) return;
    if (file.size > 25 * 1024 * 1024) { toast({ title: "File is too large", description: "Maximum size is 25 MB.", variant: "destructive" }); return; }
    setFileBusy(true);
    const ext = (file.name.split(".").pop() || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
    const folder = file.type.startsWith("image/") ? "images" : "files";
    const path = `majlis/${activeId}/${user.id}/${folder}/${Date.now()}.${ext}`;
    try {
      let storedPath = path;
      let storedOnR2 = false;
      try {
        const { data, error } = await supabase.functions.invoke("majlis-media-url", { body: { action: "upload-url", channelId: activeId, path, contentType: file.type || "application/octet-stream", size: file.size } });
        if (error || !data?.uploadUrl) throw error || new Error(data?.error || "R2 upload URL unavailable");
        const response = await fetch(data.uploadUrl, { method: "PUT", headers: data.headers || { "Content-Type": file.type }, body: file });
        if (!response.ok) throw new Error("Cloudflare upload failed (" + response.status + ")");
        storedOnR2 = true;
      } catch (r2Error) {
        // Keep messaging attachments available while R2 project credentials are being configured.
        storedPath = `${activeId}/${user.id}/${folder}/${Date.now()}.${ext}`;
        const { error: fallbackError } = await supabase.storage.from("majlis-media").upload(storedPath, file, { contentType: file.type || "application/octet-stream", upsert: false });
        if (fallbackError) throw new Error("Cloudflare R2 unavailable and storage fallback failed: " + fallbackError.message);
      }
      const { data: msg, error: sendError } = await supabase.from("chat_messages").insert({ channel_id: activeId, class_level_id: activeId, user_id: user.id, content_type: folder === "images" ? "image" : "file", text: folder === "files" ? file.name : null, media_path: storedPath }).select().single();
      if (sendError) throw sendError;
      setMessages(prev => [...prev, msg as MajlisMessage]);
      await supabase.from("chat_channels" as any).update({ last_message: folder === "images" ? "Image" : file.name, last_message_at: new Date().toISOString() }).eq("id", activeId);
    } catch (e: any) { toast({ title: "Upload failed", description: e?.message || "Please try again.", variant: "destructive" }); }
    finally { setFileBusy(false); }
  };

  const removeMessage = async (msg: ChatMessage) => {
    if (!user || (msg.user_id !== user.id && !canCreateGroups)) return;
    const { error } = await supabase.from("chat_messages").delete().eq("id", msg.id);
    if (error) toast({ title: "Couldn't delete message", description: error.message, variant: "destructive" });
    else setMessages(prev => prev.filter(m => m.id !== msg.id));
  };

  const filtered = useMemo(() => channels.filter(c => titleFor(c).toLowerCase().includes(search.toLowerCase()) || (c.last_message || "").toLowerCase().includes(search.toLowerCase())), [channels, search, titleFor]);
  const peopleFiltered = people.filter(p => (p.full_name || "").toLowerCase().includes(peopleQuery.toLowerCase()) || (p.full_name_ar || "").includes(peopleQuery));
  const fmt = (value: string) => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return <div className="h-[calc(100dvh-5rem)] min-h-[520px] w-full overflow-hidden rounded-2xl border bg-background shadow-sm">
    <div className="flex h-full min-h-0">
      <aside className={`${mobileChat ? "hidden" : "flex"} w-full shrink-0 flex-col border-r bg-card md:flex md:w-[340px] lg:w-[380px]`}>
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div className="min-w-0"><div className="text-xs font-semibold uppercase tracking-[.18em] text-primary">Tahleem Academy</div><h1 className="text-2xl font-semibold tracking-tight">Al-Majlis</h1><p className="text-xs text-muted-foreground">Conversations and study groups</p></div>
          <div className="flex gap-2">
            <button onClick={openPeople} aria-label="New conversation" title="New conversation" className="rounded-xl border p-2.5 hover:bg-accent"><UserRound size={18}/></button>
            <button onClick={() => setNewDialog(true)} aria-label="Create group" title="Create group" className="rounded-xl bg-primary p-2.5 text-primary-foreground hover:opacity-90"><Plus size={18}/></button>
          </div>
        </div>
        <div className="p-3"><div className="flex items-center gap-2 rounded-xl border bg-background px-3"><Search size={16} className="text-muted-foreground"/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Find a conversation" className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"/>{search && <button onClick={() => setSearch("")}><X size={15}/></button>}</div></div>
        <div className="flex-1 overflow-y-auto px-2 pb-3">
          {loading ? <div className="flex justify-center p-10"><Loader2 className="animate-spin text-primary"/></div> : filtered.length ? filtered.map(ch => <button key={ch.id} onClick={() => { setActiveId(ch.id); setMobileChat(true); }} className={`mb-1 flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors hover:bg-accent ${activeId === ch.id ? "bg-accent" : ""}`}>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">{ch.type === "dm" || ch.type === "direct" ? <UserRound size={19}/> : <Users size={19}/>}</div>
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{titleFor(ch)}</div><div className="truncate text-xs text-muted-foreground">{ch.last_message || (ch.type === "dm" || ch.type === "direct" ? "Private conversation" : "Group conversation")}</div></div>
            {ch.last_message_at && <span className="shrink-0 text-[10px] text-muted-foreground">{fmt(ch.last_message_at)}</span>}
          </button>) : <div className="px-5 py-14 text-center"><div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><MessageCircle size={25}/></div><p className="font-medium">No conversations yet</p><p className="mt-1 text-sm text-muted-foreground">Start a private conversation or create a study group.</p><button onClick={openPeople} className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Start a conversation</button></div>}
        </div>
        <div className="border-t px-4 py-3 text-[11px] text-muted-foreground">A quiet space for learning and connection</div>
      </aside>

      <main className={`${mobileChat ? "flex" : "hidden"} min-w-0 flex-1 flex-col md:flex`}>
        {active ? <>
          <header className="flex items-center gap-3 border-b px-4 py-3">
            <button onClick={() => setMobileChat(false)} className="rounded-lg p-2 hover:bg-accent md:hidden" aria-label="Back to conversations"><ArrowLeft size={19}/></button>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">{active.type === "dm" || active.type === "direct" ? <UserRound size={18}/> : <Users size={18}/>}</div>
            <div className="min-w-0 flex-1"><h2 className="truncate font-semibold">{titleFor(active)}</h2><p className="text-xs text-muted-foreground">{active.type === "dm" || active.type === "direct" ? "Private conversation" : `${active.member_count || 0} members`}</p></div>
          </header>
          <section className="flex-1 overflow-y-auto bg-muted/20 px-3 py-4 sm:px-6">
            {messages.length === 0 && <div className="mx-auto mt-16 max-w-xs text-center"><div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><MessageCircle size={22}/></div><p className="font-medium">Begin the conversation</p><p className="text-sm text-muted-foreground">Send a message to get things started.</p></div>}
            <div className="mx-auto flex max-w-3xl flex-col gap-3">
              {messages.map(m => {
                const mine = m.user_id === user?.id;
                const sender = profiles[m.user_id]?.full_name || "Member";
                return <div key={m.id} className={`group flex ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-2xl border px-4 py-3 shadow-sm sm:max-w-[72%] ${mine ? "border-primary/20 bg-primary/10" : "bg-card"}`}>
                    {!mine && <div className="mb-1 text-xs font-semibold text-primary">{sender}</div>}
                    {m.reply_to_id && <div className="mb-2 rounded-lg border-l-2 border-primary bg-background/70 px-2 py-1 text-xs text-muted-foreground">{m.reply_preview || "Replied to a message"}</div>}
                    {m.content_type === "image" && m.media_path ? <MajlisMedia path={m.media_path} image/> : null}
                    {m.content_type === "file" ? <div className="text-sm">Attachment: {m.media_path ? <MajlisMedia path={m.media_path}/> : (m.text || "File")}</div> : null}
                    {m.content_type === "text" && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.text}</p>}
                    <div className="mt-2 flex items-center justify-end gap-2 text-[10px] text-muted-foreground"><span>{fmt(m.created_at)}</span>{mine && <Check size={12}/>}</div>
                    <div className="mt-2 flex gap-3 border-t pt-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                      <button onClick={() => { setReplyTo(m); setEditing(null); }} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"><Reply size={13}/>Reply</button>
                      {mine && m.content_type === "text" && <button onClick={() => { setEditing(m); setDraft(m.text || ""); setReplyTo(null); }} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary"><Pencil size={13}/>Edit</button>}
                      {(mine || canModerate) && <button onClick={() => void removeMessage(m)} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"><Trash2 size={13}/>Delete</button>}
                    </div>
                  </div>
                </div>;
              })}
              <div ref={bottomRef}/>
            </div>
          </section>
          {(replyTo || editing) && <div className="flex items-center gap-2 border-t bg-card px-4 py-2 text-xs"><span className="flex-1 text-muted-foreground">{editing ? "Editing your message" : `Replying to ${profiles[replyTo!.user_id]?.full_name || "member"}: ${replyTo!.text || "attachment"}`}</span><button onClick={() => { setReplyTo(null); setEditing(null); setDraft(""); }}><X size={16}/></button></div>}
          <form onSubmit={e => { e.preventDefault(); void sendText(); }} className="flex items-end gap-2 border-t bg-card p-3 sm:p-4">
            <input ref={fileRef} type="file" accept="image/*,.pdf,.doc,.docx,.txt" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void uploadFile(f); e.currentTarget.value = ""; }}/>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={fileBusy} className="rounded-xl border p-3 text-muted-foreground hover:bg-accent disabled:opacity-50" aria-label="Attach file"><Paperclip size={18}/></button>
            <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendText(); } }} rows={1} placeholder={editing ? "Update your message…" : "Write a message…"} className="max-h-32 min-h-11 flex-1 resize-y rounded-xl border bg-background px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"/>
            <button type="submit" disabled={!draft.trim() || sending} className="rounded-xl bg-primary p-3 text-primary-foreground hover:opacity-90 disabled:opacity-40" aria-label={editing ? "Save message" : "Send message"}>{sending ? <Loader2 size={18} className="animate-spin"/> : <Send size={18}/>}</button>
          </form>
          {fileBusy && <div className="border-t px-4 py-2 text-xs text-muted-foreground">Uploading attachment…</div>}
        </> : <div className="hidden flex-1 flex-col items-center justify-center px-6 text-center md:flex"><div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-primary/10 text-primary"><MessageCircle size={30}/></div><h2 className="text-xl font-semibold">Welcome to Al-Majlis</h2><p className="mt-2 max-w-sm text-sm text-muted-foreground">Choose a conversation or start a new one. Keep discussions focused on learning and community.</p><button onClick={openPeople} className="mt-5 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground">Start a conversation</button></div>}
      </main>
    </div>
    <CreateChannelDialog open={newDialog} onOpenChange={setNewDialog} mode="group" onCreated={async id => { setNewDialog(false); await loadChannels(); setActiveId(id); setMobileChat(true); }}/>
    {peopleOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setPeopleOpen(false)}><div className="flex max-h-[80vh] w-full max-w-md flex-col rounded-2xl bg-background shadow-xl" onClick={e => e.stopPropagation()}><div className="flex items-center justify-between border-b p-4"><div><h3 className="font-semibold">New conversation</h3><p className="text-xs text-muted-foreground">Choose a person to message privately</p></div><button onClick={() => setPeopleOpen(false)} className="rounded-lg p-2 hover:bg-accent"><X size={18}/></button></div><div className="p-3"><input value={peopleQuery} onChange={e => setPeopleQuery(e.target.value)} placeholder="Search people" className="h-11 w-full rounded-xl border bg-background px-3 text-sm outline-none"/></div><div className="overflow-y-auto p-2">{peopleFiltered.map(p => <button key={p.user_id} onClick={() => void startDirect(p)} className="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-accent"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><UserRound size={18}/></div><div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{p.full_name || "Member"}</div><div className="text-xs text-muted-foreground">{p.level || "Tahleem Academy"}</div></div><MessageCircle size={17} className="text-primary"/></button>)}{!peopleFiltered.length && <p className="p-8 text-center text-sm text-muted-foreground">No people found.</p>}</div></div></div>}
  </div>;
};

export default AlMajlis;
