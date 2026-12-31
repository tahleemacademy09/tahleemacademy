import { useSearchParams } from "react-router-dom";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, Search, Plus, Users, MessageCircle, Send, Paperclip, X, Pencil, Trash2, Reply,
  UserRound, Check, CheckCheck, FileText, ArrowDown, MessageSquarePlus, Loader2, MoreVertical, Mic, Square, Radio,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import CreateChannelDialog from "@/components/majlis/CreateChannelDialog";
import MajlisLive from "@/components/majlis/MajlisLive";
import GroupInfoPanel from "@/components/majlis/GroupInfoPanel";
import type { ChatChannel, ChatMessage, UserProfile } from "@/components/majlis/types";
import { loadMajlisChannels, saveMajlisChannels, loadMajlisMessages, saveMajlisMessages } from "@/lib/majlisOfflineStore";

type MajlisProps = { adminMode?: boolean; onBroadcast?: () => void; onCreateChannel?: () => void };
type MajlisMessage = ChatMessage & { reply_to_id?: string | null; reply_preview?: string | null; mentions?: string[] | null; seen_by?: string[] | null; delivered_to?: string[] | null; audio_duration_ms?: number | null };
type Filter = "all" | "unread" | "groups" | "direct";

/* ───────────── Visual helpers ───────────── */

// Eight-point star (khatam) tile — two overlapping squares. Used as a quiet texture.
const star = (color: string, opacity: number) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='56' viewBox='0 0 56 56'%3E%3Cg fill='none' stroke='${color}' stroke-opacity='${opacity}' stroke-width='1'%3E%3Crect x='15' y='15' width='26' height='26'/%3E%3Crect x='15' y='15' width='26' height='26' transform='rotate(45 28 28)'/%3E%3C/g%3E%3C/svg%3E")`;
const STAR_GOLD = star("%23c8a951", 0.22);
const STAR_CHAT = star("%23558c75", 0.13);

const PALETTE: Array<[string, string]> = [
  ["155 55% 15%", "155 42% 30%"],
  ["172 42% 20%", "172 36% 36%"],
  ["42 55% 38%", "42 52% 56%"],
  ["150 20% 36%", "150 18% 54%"],
  ["98 26% 26%", "98 22% 44%"],
];

const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
const initials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "؟";
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const Avatar: React.FC<{ name: string; url?: string | null; group?: boolean; size?: number; className?: string }> = ({ name, url, group, size = 52, className = "" }) => {
  const [a, b] = PALETTE[hash(name || "x") % PALETTE.length];
  const shape = group ? "rounded-[30%]" : "rounded-full";
  const style: React.CSSProperties = { width: size, height: size, background: `linear-gradient(145deg, hsl(${a}), hsl(${b}))` };
  if (url && !group) return <img src={url} alt="" style={{ width: size, height: size }} className={`${shape} shrink-0 object-cover ring-1 ring-black/5 ${className}`}/>;
  return (
    <div style={style} className={`${shape} relative flex shrink-0 items-center justify-center text-white shadow-sm ring-1 ring-black/5 ${className}`} aria-hidden>
      {group ? <Users size={size * 0.42} strokeWidth={1.9}/> : <span style={{ fontSize: size * 0.36 }} className="font-semibold tracking-wide">{initials(name)}</span>}
    </div>
  );
};

const isSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const fmtTime = (v: string) => new Date(v).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
const listTime = (v: string) => {
  const d = new Date(v), now = new Date();
  if (isSameDay(d, now)) return fmtTime(v);
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (isSameDay(d, y)) return "Yesterday";
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
};
const dayLabel = (v: string) => {
  const d = new Date(v), now = new Date();
  if (isSameDay(d, now)) return "Today";
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (isSameDay(d, y)) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
};
const isDm = (c: ChatChannel) => c.type === "dm" || c.type === "direct";

/* ───────────── Attachments ───────────── */

const MajlisMedia: React.FC<{ path: string; image?: boolean; audio?: boolean; label?: string | null; mine?: boolean }> = ({ path, image = false, audio = false, label, mine }) => {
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

  if (image) {
    if (!url) return <div className="h-40 w-56 animate-pulse rounded-xl bg-black/10"/>;
    return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Shared image" className="max-h-72 w-full max-w-[18rem] rounded-xl object-cover"/></a>;
  }
  const name = label || path.split("/").pop() || "Attachment";
  if (audio) return <audio controls preload="metadata" src={url || undefined} className="max-w-[min(68vw,280px)]" />;
  return (
    <a href={url || undefined} target="_blank" rel="noreferrer" className={`flex items-center gap-3 rounded-xl px-3 py-2.5 ${mine ? "bg-white/10 hover:bg-white/15" : "bg-muted hover:bg-accent"} transition-colors`}>
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${mine ? "bg-white/15" : "bg-primary/10 text-primary"}`}><FileText size={19}/></span>
      <span className="min-w-0"><span className="block truncate text-sm font-medium">{name}</span><span className="block text-[11px] opacity-70">{url ? "Tap to open" : "Preparing file…"}</span></span>
    </a>
  );
};

/* ───────────── Page ───────────── */

const AlMajlis: React.FC<MajlisProps> = ({ adminMode = false }) => {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const canModerate = adminMode || hasRole?.("admin") || hasRole?.("teacher") || hasRole?.("super_admin");
  const [showMajlisLive, setShowMajlisLive] = useState(() => new URLSearchParams(window.location.search).get("open") === "live");
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);
  // Restore a lightweight last-known messenger snapshot so opening Al-Majlis
  // paints the conversation list immediately while Supabase refreshes it.
  const [channels, setChannels] = useState<ChatChannel[]>(() => {
    try { return JSON.parse(localStorage.getItem("majlis:channels:" + (user?.id || "")) || "[]"); } catch { return []; }
  });
  const [profiles, setProfiles] = useState<Record<string, UserProfile>>({});
  const [messages, setMessages] = useState<MajlisMessage[]>([]);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [activeId, setActiveId] = useState<string | null>(() => {
    try { return localStorage.getItem("majlis:active:" + (user?.id || "")); } catch { return null; }
  });
  // Notification deep link: ?channel_id=… opens that conversation.
  const [searchParams] = useSearchParams();
  const linkedChannel = searchParams.get("channel_id");
  useEffect(() => {
    if (!linkedChannel) return;
    setActiveId(linkedChannel);
    setMobileChat(true);
  }, [linkedChannel]);
  const [people, setPeople] = useState<UserProfile[]>([]);
  const [peopleQuery, setPeopleQuery] = useState("");
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [selectedMsg, setSelectedMsg] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MajlisMessage | null>(null);
  const [hiddenMessageIds, setHiddenMessageIds] = useState<string[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [messageInfo, setMessageInfo] = useState<MajlisMessage | null>(null);
  const [infoProfiles, setInfoProfiles] = useState<Record<string, UserProfile>>({});
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderChunks = useRef<Blob[]>([]);
  const recordStartedAt = useRef(0);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [loading, setLoading] = useState(() => channels.length === 0);
  const [sending, setSending] = useState(false);
  const [newDialog, setNewDialog] = useState(false);
  const [newConversationOpen, setNewConversationOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [mobileChat, setMobileChat] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [messengerSettings, setMessengerSettings] = useState({ previews: true, enterToSend: true, compact: false });
  const messageCache = useRef<Record<string, MajlisMessage[]>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const activeIdRef = useRef<string | null>(null);
  const channelIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user?.id || !channels.length) return;
    try { localStorage.setItem("majlis:channels:" + user.id, JSON.stringify(channels)); } catch {}
    void saveMajlisChannels(user.id, channels).catch(() => {});
  }, [channels, user?.id]);

  // Hydrate the persistent device cache after a full app restart. The user ID is
  // part of every key, so one account never reads another account's conversations.
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void loadMajlisChannels(user.id).then(saved => {
      if (cancelled || !saved?.length) return;
      setChannels(current => current.length ? current : saved);
      if (!activeIdRef.current) setActiveId(saved[0].id);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !activeId) return;
    try { localStorage.setItem("majlis:active:" + user.id, activeId); } catch {}
  }, [activeId, user?.id]);

  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);

  const active = channels.find(c => c.id === activeId) || null;
  const titleFor = useCallback((ch: ChatChannel) => {
    const partner = (ch as any).dm_partner_id;
    return isDm(ch)
      ? profiles[partner]?.full_name || (ch as any).dm_partner_name || "Private conversation"
      : ch.name || ch.name_ar || "Group conversation";
  }, [profiles]);
  const avatarFor = useCallback((ch: ChatChannel) => isDm(ch) ? profiles[(ch as any).dm_partner_id]?.avatar_url : ch.avatar, [profiles]);

  const loadChannels = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    const { data: memberships, error: memberError } = await supabase.from("chat_members" as any).select("channel_id,last_read_at").eq("user_id", user.id);
    if (memberError) {
      // Offline is not an empty inbox: restore the last list saved on this device.
      let localChannels: ChatChannel[] = [];
      try {
        const raw = localStorage.getItem("majlis:channels:" + user.id);
        if (raw) localChannels = JSON.parse(raw) as ChatChannel[];
      } catch {}
      if (!localChannels.length) {
        try { localChannels = (await loadMajlisChannels(user.id)) || []; } catch {}
      }
      if (localChannels.length) {
        setChannels(localChannels);
        channelIdsRef.current = new Set(localChannels.map(ch => ch.id));
        if (!activeIdRef.current) setActiveId(localChannels[0].id);
      }
      if (navigator.onLine) toast({ title: "Couldn't refresh conversations", description: memberError.message, variant: "destructive" });
      setLoading(false);
      return;
    }
    const readMap: Record<string, string | null> = {};
    (memberships || []).forEach((m: any) => { if (m.channel_id) readMap[m.channel_id] = m.last_read_at; });
    const ids = Object.keys(readMap);
    if (!ids.length) { setChannels([]); setLoading(false); return; }
    const { data, error } = await supabase.from("chat_channels" as any).select("*").in("id", ids).order("last_message_at", { ascending: false, nullsFirst: false });
    if (error) {
      if (navigator.onLine) toast({ title: "Couldn't refresh conversations", description: error.message, variant: "destructive" });
      setLoading(false);
      return;
    }
    const rows = (data || []) as unknown as ChatChannel[];
    channelIdsRef.current = new Set(rows.map(r => r.id));
    // Paint the channel list as soon as its two essential queries finish.
    // Direct-message profile enrichment is deliberately secondary and runs
    // after the list is visible, instead of delaying the whole screen.
    setChannels(prev => rows.map(r => {
      const old = prev.find(c => c.id === r.id) as any;
      return old ? { ...r, dm_partner_id: old.dm_partner_id, dm_partner_name: old.dm_partner_name } as any : r;
    }));
    if (!activeIdRef.current && rows.length) setActiveId(rows[0].id);
    setLoading(false);
    const direct = rows.filter(isDm);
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
    const merged = rows.map(c => {
      const e = enriched.find(x => x.id === c.id);
      return e ? { ...e, dm_partner_name: map[e.dm_partner_id]?.full_name } : c;
    });

    // Enrich visible channels with direct-message partner names and photos.
    setChannels(merged as ChatChannel[]);

    // Rebuild each preview from the actual newest message, rather than trusting
    // stale chat_channels.last_message values left by older message writes.
    void Promise.all(merged.map(async ch => {
      const { data: latest, error: latestError } = await supabase.from("chat_messages").select("text,content_type,created_at")
        .eq("channel_id", ch.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (latestError) return null;
      if (!latest) return { id: ch.id, preview: null, at: null };
      const preview = latest.content_type === "image" ? "Photo"
        : latest.content_type === "audio" ? "Voice message"
        : latest.content_type === "file" ? (latest.text || "File")
        : (latest.text || "").slice(0, 120);
      return { id: ch.id, preview, at: latest.created_at };
    })).then(previews => {
      const valid = previews.filter(Boolean) as Array<{id:string;preview:string|null;at:string|null}>;
      if (valid.length) setChannels(prev => prev.map(ch => {
        const p = valid.find(x => x.id === ch.id);
        return p ? { ...ch, last_message: p.preview, last_message_at: p.at } : ch;
      }).sort((a,b) => (b.last_message_at ? new Date(b.last_message_at).getTime() : 0) - (a.last_message_at ? new Date(a.last_message_at).getTime() : 0)));
    });

    // Warm every conversation in small background batches. Once a chat has been opened
    // once, switching back to it renders from this in-memory cache without waiting for Supabase.
    void (async () => {
      for (let i = 0; i < merged.length; i += 5) {
        await Promise.all(merged.slice(i, i + 5).map(async ch => {
          if (messageCache.current[ch.id]) return;
          const { data } = await supabase.from("chat_messages").select("*").eq("channel_id", ch.id).order("created_at", { ascending: false }).limit(50);
          if (data) {
            const cachedMessages = (data as MajlisMessage[]).reverse();
            messageCache.current[ch.id] = cachedMessages;
            void saveMajlisMessages(user.id, ch.id, cachedMessages).catch(() => {});
          }
        }));
      }
    })();

    // Unread counts are secondary; calculate them after the list and chat are already visible.
    const counts: Record<string, number> = {};
    await Promise.all(rows.map(async ch => {
      let q = supabase.from("chat_messages").select("id", { count: "exact", head: true }).eq("channel_id", ch.id).neq("user_id", user.id);
      if (readMap[ch.id]) q = q.gt("created_at", readMap[ch.id] as string);
      const { count } = await q;
      counts[ch.id] = count || 0;
    }));
    const current = activeIdRef.current;
    if (current) counts[current] = 0;
    setUnread(counts);
  }, [user?.id, toast]);

  useEffect(() => { void loadChannels(); }, [user?.id]);

  // Restore personal messenger preferences.
  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    void supabase.from("majlis_user_preferences" as any).select("settings").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => {
        if (!alive || !data?.settings) return;
        setMessengerSettings(s => ({ ...s, ...(data.settings as any) }));
        setHiddenMessageIds(Array.isArray((data.settings as any).hiddenMessageIds) ? (data.settings as any).hiddenMessageIds : []);
      });
    return () => { alive = false; };
  }, [user?.id]);

  const saveMessengerSettings = async (next: typeof messengerSettings) => {
    setMessengerSettings(next);
    if (!user?.id) return;
    const { error } = await supabase.from("majlis_user_preferences" as any).upsert(
      { user_id: user.id, settings: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" }
    );
    if (error) toast({ title: "Settings weren't saved", description: error.message, variant: "destructive" });
  };

  // Live updates for the conversation list (new messages in any of my conversations)
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase.channel("al-majlis-list-" + user.id)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages" }, payload => {
        const m = payload.new as any;
        if (!m?.channel_id || !channelIdsRef.current.has(m.channel_id)) return;
        const preview = m.content_type === "image" ? "Photo" : m.content_type === "audio" ? "Voice message" : m.content_type === "file" ? (m.text || "File") : (m.text || "").slice(0, 120);
        setChannels(prev => prev
          .map(c => c.id === m.channel_id ? { ...c, last_message: preview, last_message_at: m.created_at } : c)
          .sort((a, b) => (b.last_message_at ? new Date(b.last_message_at).getTime() : 0) - (a.last_message_at ? new Date(a.last_message_at).getTime() : 0)));
        if (m.user_id !== user.id && m.channel_id !== activeIdRef.current) setUnread(u => ({ ...u, [m.channel_id]: (u[m.channel_id] || 0) + 1 }));
      }).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [user?.id]);

  useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    let cancelled = false;
    setUnread(u => ({ ...u, [activeId]: 0 }));
    setSelectedMsg(null);
    // Render cached messages synchronously; refresh quietly in the background.
    const cached = messageCache.current[activeId];
    setMessages((cached || []).filter(m => !hiddenMessageIds.includes(m.id)));

    // Restore the last saved conversation from IndexedDB before attempting the
    // network request. This works after closing/reopening the app with no data.
    if (user?.id && !cached?.length) {
      void loadMajlisMessages(user.id, activeId).then(saved => {
        if (!cancelled && saved?.length) {
          messageCache.current[activeId] = saved as MajlisMessage[];
          setMessages((saved as MajlisMessage[]).filter(m => !hiddenMessageIds.includes(m.id)));
        }
      }).catch(() => {});
    }

    const load = async () => {
      const { data, error } = await supabase.from("chat_messages").select("*").eq("channel_id", activeId).order("created_at", { ascending: true }).limit(100);
      if (!cancelled) {
        if (error && !messageCache.current[activeId]?.length) toast({ title: "Couldn't load messages", description: error.message, variant: "destructive" });
        const fresh = (data || []) as MajlisMessage[];
        if (!error) {
          messageCache.current[activeId] = fresh;
          if (user?.id) void saveMajlisMessages(user.id, activeId, fresh).catch(() => {});
          setMessages(fresh.filter(m => !hiddenMessageIds.includes(m.id)));
        }
        const ids = [...new Set((data || []).map((m: any) => m.user_id).filter((id: string) => id !== user?.id))];
        if (ids.length) {
          const { data: ps } = await supabase.rpc("majlis_profiles" as any, { p_ids: ids });
          if (!cancelled && ps) setProfiles(p => ({ ...p, ...Object.fromEntries((ps as UserProfile[]).map(x => [x.user_id, x])) }));
        }
        void supabase.rpc("majlis_mark_delivered" as any, { p_channel: activeId });
        void supabase.rpc("majlis_mark_seen" as any, { p_channel: activeId });
      }
    };
    void load();
    const channel = supabase.channel("al-majlis-" + activeId)
      .on("postgres_changes", { event: "*", schema: "public", table: "chat_messages", filter: "channel_id=eq." + activeId }, payload => {
        if (payload.eventType === "INSERT") setMessages(prev => {
          const next = prev.some(m => m.id === (payload.new as any).id) ? prev : [...prev, payload.new as MajlisMessage];
          messageCache.current[activeId] = next;
          if (user?.id) void saveMajlisMessages(user.id, activeId, next).catch(() => {});
          return next;
        });
        if (payload.eventType === "UPDATE") setMessages(prev => {
          const next = prev.map(m => m.id === (payload.new as any).id ? payload.new as MajlisMessage : m);
          messageCache.current[activeId] = next;
          if (user?.id) void saveMajlisMessages(user.id, activeId, next).catch(() => {});
          return next;
        });
        if (payload.eventType === "DELETE") setMessages(prev => {
          const next = prev.filter(m => m.id !== (payload.old as any).id);
          messageCache.current[activeId] = next;
          if (user?.id) void saveMajlisMessages(user.id, activeId, next).catch(() => {});
          return next;
        });
      })
      .subscribe(status => {
        // A notification can wake a suspended browser tab after its Realtime
        // socket was paused. Re-sync immediately after the socket rejoins.
        if (status === "SUBSCRIBED") void load();
      });

    const refreshWhenActive = () => {
      if (document.visibilityState === "visible") void load();
    };
    const onNotificationMessage = (event: MessageEvent) => {
      if (event.data?.type === "NOTIFICATION_CLICK") void load();
    };
    window.addEventListener("focus", refreshWhenActive);
    window.addEventListener("pageshow", refreshWhenActive);
    document.addEventListener("visibilitychange", refreshWhenActive);
    navigator.serviceWorker?.addEventListener("message", onNotificationMessage);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", refreshWhenActive);
      window.removeEventListener("pageshow", refreshWhenActive);
      document.removeEventListener("visibilitychange", refreshWhenActive);
      navigator.serviceWorker?.removeEventListener("message", onNotificationMessage);
      void supabase.removeChannel(channel);
    };
  }, [activeId, user?.id, toast, hiddenMessageIds]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages.length, activeId]);

  // Load participant names for @mentions in the active conversation.
  useEffect(() => {
    if (!activeId) return;
    let alive = true;
    void (async () => {
      const { data } = await supabase.from("chat_members" as any).select("user_id").eq("channel_id", activeId);
      const ids = [...new Set((data || []).map((x: any) => x.user_id).filter((id: string) => id !== user?.id))];
      if (!ids.length) return;
      const missing = ids.filter(id => !profiles[id]);
      if (!missing.length) return;
      const { data: peopleData } = await supabase.rpc("majlis_profiles" as any, { p_ids: missing });
      if (alive && peopleData) setProfiles(p => ({ ...p, ...Object.fromEntries((peopleData as UserProfile[]).map(x => [x.user_id, x])) }));
    })();
    return () => { alive = false; };
  }, [activeId, user?.id]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return Object.values(profiles).filter(p => p.user_id !== user?.id && (p.full_name || "").toLowerCase().includes(q) || p.user_id !== user?.id && (p.full_name_ar || "").includes(mentionQuery)).slice(0, 6);
  }, [mentionQuery, profiles, user?.id]);

  const insertMention = (person: UserProfile) => {
    const name = person.full_name || person.full_name_ar || "Member";
    setDraft(value => value.replace(/(^|\\s)@[^\\s@]*$/, (_match, prefix) => prefix + "@" + name + " "));
    setMentionQuery(null);
    textRef.current?.focus();
  };

  const persistHiddenMessages = async (ids: string[]) => {
    setHiddenMessageIds(ids);
    if (!user?.id) return;
    const settings = { ...messengerSettings, hiddenMessageIds: ids };
    const { error } = await supabase.from("majlis_user_preferences" as any).upsert(
      { user_id: user.id, settings, updated_at: new Date().toISOString() }, { onConflict: "user_id" }
    );
    if (error) toast({ title: "Couldn't update your message list", description: error.message, variant: "destructive" });
  };

  const onScroll = () => {
    const el = scrollRef.current; if (!el) return;
    setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight > 320);
  };

  const growTextarea = () => {
    const el = textRef.current; if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 128) + "px";
  };
  useEffect(growTextarea, [draft]);

  const openPeople = async () => {
    setPeopleOpen(true); setPeopleQuery("");
    const { data, error } = await supabase.rpc("majlis_member_directory" as any);
    if (error) toast({ title: "Couldn't load members", description: error.message, variant: "destructive" });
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
      else setMessages(prev => {
        const next = prev.map(m => m.id === editing.id ? { ...m, text: value } : m);
        messageCache.current[activeId] = next;
        void saveMajlisMessages(user.id, activeId, next).catch(() => {});
        return next;
      });
      setEditing(null);
    } else {
      const payload: any = { channel_id: activeId, class_level_id: activeId, user_id: user.id, content_type: "text", text: value };
      if (replyTo) { payload.reply_to_id = replyTo.id; payload.reply_preview = (replyTo.text || "").slice(0, 120); }
      const mentionIds = Object.values(profiles).filter(p => p.user_id !== user.id && [p.full_name, p.full_name_ar].some(n => n && value.includes("@" + n))).map(p => p.user_id);
      if (mentionIds.length) payload.mentions = [...new Set(mentionIds)];
      const { data, error } = await supabase.from("chat_messages").insert(payload).select().single();
      if (error) toast({ title: "Message wasn't sent", description: error.message, variant: "destructive" });
      else {
        setMessages(prev => {
          const next = prev.some(m => m.id === (data as any).id) ? prev : [...prev, data as MajlisMessage];
          messageCache.current[activeId] = next;
          void saveMajlisMessages(user.id, activeId, next).catch(() => {});
          return next;
        });
        await supabase.from("chat_channels" as any).update({ last_message: value.slice(0, 120), last_message_at: new Date().toISOString() }).eq("id", activeId);
        setChannels(prev => prev.map(c => c.id === activeId ? { ...c, last_message: value.slice(0, 120), last_message_at: new Date().toISOString() } : c));
      }
      setReplyTo(null);
    }
    setDraft(""); setSending(false);
  };

  const uploadFile = async (file: File, voice = false, durationMs = 0) => {
    if (!user || !activeId) return;
    if (file.size > 25 * 1024 * 1024) { toast({ title: "File is too large", description: "Maximum size is 25 MB.", variant: "destructive" }); return; }
    setFileBusy(true);
    const ext = (file.name.split(".").pop() || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
    const folder = voice ? "audio" : file.type.startsWith("image/") ? "images" : "files";
    const path = `majlis/${activeId}/${user.id}/${folder}/${Date.now()}.${ext}`;
    try {
      let storedPath = path;
      try {
        const { data, error } = await supabase.functions.invoke("majlis-media-url", { body: { action: "upload-url", channelId: activeId, path, contentType: file.type || "application/octet-stream", size: file.size } });
        if (error || !data?.uploadUrl) throw error || new Error(data?.error || "R2 upload URL unavailable");
        const response = await fetch(data.uploadUrl, { method: "PUT", headers: data.headers || { "Content-Type": file.type }, body: file });
        if (!response.ok) throw new Error("Cloudflare upload failed (" + response.status + ")");
      } catch (r2Error) {
        // Keep messaging attachments available while R2 project credentials are being configured.
        storedPath = `${activeId}/${user.id}/${folder}/${Date.now()}.${ext}`;
        const { error: fallbackError } = await supabase.storage.from("majlis-media").upload(storedPath, file, { contentType: file.type || "application/octet-stream", upsert: false });
        if (fallbackError) throw new Error("Cloudflare R2 unavailable and storage fallback failed: " + fallbackError.message);
      }
      const { data: msg, error: sendError } = await supabase.from("chat_messages").insert({ channel_id: activeId, class_level_id: activeId, user_id: user.id, content_type: voice ? "audio" : folder === "images" ? "image" : "file", text: voice ? null : folder === "files" ? file.name : null, media_path: storedPath, audio_duration_ms: voice ? durationMs : null }).select().single();
      if (sendError) throw sendError;
      setMessages(prev => {
        const next = [...prev, msg as MajlisMessage];
        messageCache.current[activeId] = next;
        void saveMajlisMessages(user.id, activeId, next).catch(() => {});
        return next;
      });
      await supabase.from("chat_channels" as any).update({ last_message: voice ? "Voice message" : folder === "images" ? "Image" : file.name, last_message_at: new Date().toISOString() }).eq("id", activeId);
    } catch (e: any) { toast({ title: "Upload failed", description: e?.message || "Please try again.", variant: "destructive" }); }
    finally { setFileBusy(false); }
  };

  const removeMessage = async (msg: MajlisMessage, scope: "me" | "everyone") => {
    if (!user || (scope === "everyone" && msg.user_id !== user.id && !canModerate)) return;
    if (scope === "me") {
      await persistHiddenMessages([...new Set([...hiddenMessageIds, msg.id])]);
      setMessages(prev => prev.filter(m => m.id !== msg.id));
      if (activeId) {
        const next = (messageCache.current[activeId] || []).filter(m => m.id !== msg.id);
        messageCache.current[activeId] = next;
        void saveMajlisMessages(user.id, activeId, next).catch(() => {});
      }
    } else {
      const { error } = await supabase.from("chat_messages").delete().eq("id", msg.id);
      if (error) toast({ title: "Couldn't delete message", description: error.message, variant: "destructive" });
      else setMessages(prev => {
        const next = prev.filter(m => m.id !== msg.id);
        if (activeId) {
          messageCache.current[activeId] = next;
          void saveMajlisMessages(user.id, activeId, next).catch(() => {});
        }
        return next;
      });
      if (!error && activeId) {
        // The database has already rebuilt the preview; copy it into the list.
        const { data: row } = await supabase.from("chat_channels" as any).select("last_message,last_message_at").eq("id", activeId).maybeSingle();
        if (row) setChannels(prev => prev.map(c => c.id === activeId ? { ...c, ...(row as any) } : c));
      }
    }
    setDeleteTarget(null);
    setSelectedMsg(null);
  };

  const startVoiceRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast({ title: "Voice recording isn't supported", description: "Use a browser with microphone recording support.", variant: "destructive" }); return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(t => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      recorderChunks.current = [];
      recorder.ondataavailable = e => { if (e.data.size) recorderChunks.current.push(e.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(recorderChunks.current, { type: recorder.mimeType || "audio/webm" });
        const ext = blob.type.includes("mp4") ? "m4a" : "webm";
        if (blob.size) void uploadFile(new File([blob], "voice-note." + ext, { type: blob.type }), true, Date.now() - recordStartedAt.current);
        setRecording(false); setRecordSeconds(0);
      };
      recorderRef.current = recorder; recordStartedAt.current = Date.now(); recorder.start(250); setRecording(true);
      const tick = () => { if (recorderRef.current?.state !== "recording") return; setRecordSeconds(Math.floor((Date.now()-recordStartedAt.current)/1000)); window.setTimeout(tick,500); };
      tick();
    } catch (e: any) { toast({ title: "Microphone access denied", description: e?.message || "Allow microphone access.", variant: "destructive" }); }
  };
  const stopVoiceRecording = () => { if (recorderRef.current?.state === "recording") recorderRef.current.stop(); recorderRef.current = null; };
  const openMessageInfo = async (msg: MajlisMessage) => {
    const { data: latest } = await supabase.from("chat_messages").select("seen_by,delivered_to").eq("id", msg.id).maybeSingle();
    const fresh = { ...msg, ...(latest || {}) } as MajlisMessage;
    setMessageInfo(fresh);
    const ids = [...new Set([...(fresh.delivered_to || []), ...(fresh.seen_by || [])])];
    if (!ids.length) { setInfoProfiles({}); return; }
    const { data } = await supabase.rpc("majlis_profiles" as any, { p_ids: ids });
    setInfoProfiles(Object.fromEntries(((data || []) as UserProfile[]).map(p => [p.user_id, p])));
  };

  const totalUnread = useMemo(() => (Object.values(unread) as number[]).reduce((a, b) => a + b, 0), [unread]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return channels.filter(c => {
      if (filter === "unread" && !(unread[c.id] > 0)) return false;
      if (filter === "groups" && isDm(c)) return false;
      if (filter === "direct" && !isDm(c)) return false;
      return !q || titleFor(c).toLowerCase().includes(q) || (c.last_message || "").toLowerCase().includes(q);
    });
  }, [channels, search, filter, unread, titleFor]);

  const peopleFiltered = people.filter(p => (p.full_name || "").toLowerCase().includes(peopleQuery.toLowerCase()) || (p.full_name_ar || "").includes(peopleQuery));

  // Message rows with day dividers + grouping of consecutive messages from one sender
  const rows = useMemo(() => {
    const out: Array<{ kind: "day"; key: string; label: string } | { kind: "msg"; key: string; m: MajlisMessage; first: boolean; last: boolean }> = [];
    messages.forEach((m, i) => {
      const prev = messages[i - 1], next = messages[i + 1];
      if (!prev || !isSameDay(new Date(prev.created_at), new Date(m.created_at))) out.push({ kind: "day", key: "d-" + m.id, label: dayLabel(m.created_at) });
      const near = (a?: MajlisMessage, b?: MajlisMessage) => !!a && !!b && a.user_id === b.user_id && isSameDay(new Date(a.created_at), new Date(b.created_at)) && Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) < 5 * 60000;
      out.push({ kind: "msg", key: m.id, m, first: !near(prev, m), last: !near(m, next) });
    });
    return out;
  }, [messages]);

  const filters: Array<{ id: Filter; label: string }> = [
    { id: "all", label: "All" },
    { id: "unread", label: totalUnread ? `Unread · ${totalUnread > 99 ? "99+" : totalUnread}` : "Unread" },
    { id: "groups", label: "Groups" },
    { id: "direct", label: "Direct" },
  ];

  const activeIsDm = active ? isDm(active) : false;
  const activePartner = active ? profiles[(active as any).dm_partner_id] : undefined;

  return <div className="h-[100dvh] min-h-0 w-full overflow-hidden overscroll-none bg-transparent" style={{ position: "fixed", inset: 0, overscrollBehavior: "none" }}>
    <style>{`
      @keyframes majlis-pop { from { opacity: 0; transform: translateY(6px) scale(.98); } to { opacity: 1; transform: none; } }
      .majlis-pop { animation: majlis-pop .18s ease-out; }
      @media (prefers-reduced-motion: reduce) { .majlis-pop { animation: none; } }
    `}</style>
    <div className="flex h-full min-h-0">

      {/* ───────── Conversation list ───────── */}
      <aside className={`${mobileChat ? "hidden" : "flex"} w-full shrink-0 flex-col bg-transparent md:flex md:w-[360px] md:border-r lg:w-[396px]`}>
        <header className="relative overflow-hidden bg-sidebar px-3 py-3 text-sidebar-foreground sm:px-4" style={{ backgroundImage: "radial-gradient(ellipse at 12% 0%, rgba(200,169,81,.22), transparent 42%), linear-gradient(135deg, rgba(255,255,255,.045) 25%, transparent 25%, transparent 50%, rgba(255,255,255,.035) 50%, rgba(255,255,255,.035) 75%, transparent 75%)", backgroundSize: "auto, 34px 34px" }}>
          <div className="pointer-events-none absolute -right-12 -top-16 h-36 w-36 rounded-full bg-gold/15 blur-3xl"/>
          <div className="relative flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 items-center gap-1.5">
              <h1 className="font-display text-lg font-semibold leading-none tracking-tight text-white sm:text-xl">Al-Majlis</h1>
              <span lang="ar" dir="rtl" className="font-arabic text-base leading-none text-gold">المجلس</span>
            </div>
            <button type="button" onClick={() => setShowMajlisLive(true)} aria-label="Open Majlis Live" title="Majlis Live" className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-400/15 px-3 text-[11px] font-bold text-amber-100 ring-1 ring-white/10 transition hover:bg-amber-400/25"><Radio size={14}/> <span>Live</span></button>
            <button type="button" onClick={openPeople} aria-label="Search registered members" title="Search members" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/20"><Search size={17}/></button>
            <div className="flex shrink-0 items-center gap-1.5">
              <button onClick={() => setNewConversationOpen(true)} aria-label="New chat or group" title="New chat or create group" className="flex h-9 w-9 items-center justify-center rounded-full bg-gold text-gold-foreground shadow-gold transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><MessageSquarePlus size={17}/></button>
              <button onClick={() => setSettingsOpen(true)} aria-label="More options and settings" title="More options and settings" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 backdrop-blur transition hover:bg-white/20"><MoreVertical size={19}/></button>
            </div>
          </div>
        </header>

        <div role="tablist" aria-label="Filter conversations" className="flex gap-2 overflow-x-auto px-4 pb-1 pt-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {filters.map(f => <button key={f.id} role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)} className={`shrink-0 rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${filter === f.id ? "bg-primary text-primary-foreground shadow-sm" : "bg-muted text-muted-foreground hover:bg-accent"}`}>{f.label}</button>)}
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-2 pt-2">
          {loading ? <div className="space-y-1 px-2" aria-busy="true">{[0, 1, 2, 3, 4].map(i => <div key={i} className="flex items-center gap-3 p-3"><div className="h-[52px] w-[52px] animate-pulse rounded-full bg-muted"/><div className="flex-1 space-y-2"><div className="h-3.5 w-1/3 animate-pulse rounded bg-muted"/><div className="h-3 w-3/4 animate-pulse rounded bg-muted"/></div></div>)}</div>
            : filtered.length ? filtered.map(ch => {
              const name = titleFor(ch), n = unread[ch.id] || 0, on = activeId === ch.id;
              return <button key={ch.id} onClick={() => { setActiveId(ch.id); setMobileChat(true); }} className={`group relative mb-0.5 flex w-full items-center gap-3.5 rounded-2xl px-3 ${messengerSettings.compact ? "py-2" : "py-3"} text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? "bg-accent" : "hover:bg-muted/70"}`}>
                {on && <span className="absolute left-0 top-1/2 h-8 w-1 -translate-y-1/2 rounded-r-full bg-gold"/>}
                <Avatar name={name} url={avatarFor(ch)} group={!isDm(ch)}/>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span dir="auto" className={`truncate text-[15px] ${n ? "font-semibold text-foreground" : "font-medium text-foreground"}`}>{name}</span>
                    {ch.last_message_at && <span className={`shrink-0 text-[11px] tabular-nums ${n ? "font-semibold text-primary" : "text-muted-foreground"}`}>{listTime(ch.last_message_at)}</span>}
                  </div>
                  <div className={`${messengerSettings.compact ? "mt-0" : "mt-0.5"} flex items-center justify-between gap-2`}>
                    <span dir="auto" className={`truncate text-[13px] ${n ? "text-foreground/80" : "text-muted-foreground"}`}>{messengerSettings.previews ? (ch.last_message || (isDm(ch) ? "Say salaam to start" : "No messages yet")) : "Open conversation"}</span>
                    {n > 0 && <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-gold px-1.5 text-[11px] font-bold text-gold-foreground">{n > 99 ? "99+" : n}</span>}
                  </div>
                </div>
              </button>;
            }) : <div className="px-6 py-14 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[30%] bg-primary/10 text-primary" style={{ backgroundImage: STAR_CHAT, backgroundSize: "28px" }}><MessageCircle size={26}/></div>
              {channels.length ? <>
                <p className="font-medium">Nothing matches</p>
                <p className="mt-1 text-sm text-muted-foreground">Try another filter or clear your search.</p>
                <button onClick={() => { setFilter("all"); setSearch(""); }} className="mt-4 rounded-full bg-muted px-4 py-2 text-sm font-medium hover:bg-accent">Show all conversations</button>
              </> : <>
                <p className="font-medium">No conversations yet</p>
                <p className="mt-1 text-sm text-muted-foreground">Message a classmate or teacher, or start a study group.</p>
                <div className="mt-5 flex justify-center gap-2">
                  <button onClick={() => setNewConversationOpen(true)} className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">Start a conversation</button>
                </div>
              </>}
            </div>}
        </div>

      </aside>

      {/* ───────── Conversation ───────── */}
      <main className={`${mobileChat ? "flex" : "hidden"} min-w-0 flex-1 flex-col md:flex`}>
        {active ? <>
          <header className="flex items-center gap-3 border-b border-emerald-950/10 bg-[#075e45] px-3 py-3 text-white shadow-sm sm:px-5">
            <button onClick={() => setMobileChat(false)} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-accent md:hidden" aria-label="Back to conversations"><ArrowLeft size={20}/></button>
            <Avatar name={titleFor(active)} url={avatarFor(active)} group={!activeIsDm} size={44}/>
            <div className="min-w-0 flex-1">
              <h2 dir="auto" className="truncate font-sans text-[15px] font-semibold leading-tight text-white">{titleFor(active)}</h2>
              <p className="mt-0.5 truncate text-xs text-white/75">{activeIsDm ? (activePartner?.level || "Private conversation") : `${active.member_count || 0} members`}</p>
            </div>
            {!activeIsDm && <button type="button" onClick={() => setGroupInfoOpen(true)} aria-label="Group information" title="Group information" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 hover:bg-white/20"><Users size={19}/></button>}
          </header>

          <section ref={scrollRef} onScroll={onScroll} onClick={() => setSelectedMsg(null)} className="relative flex-1 overflow-y-auto bg-[#efeae2] px-3 py-4 sm:px-6" style={{ backgroundImage: "radial-gradient(ellipse at 15% 10%, rgba(200,169,81,.10), transparent 38%), radial-gradient(ellipse at 85% 80%, rgba(21,94,69,.09), transparent 42%), repeating-linear-gradient(45deg, rgba(21,94,69,.035) 0 1px, transparent 1px 18px), repeating-linear-gradient(-45deg, rgba(200,169,81,.035) 0 1px, transparent 1px 18px)" }}>
            {messages.length === 0 && <div className="mx-auto mt-16 max-w-xs rounded-3xl bg-card/90 p-6 text-center shadow-premium">
              <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-[30%] bg-primary/10 text-primary"><MessageCircle size={24}/></div>
              <p className="font-display text-lg font-semibold">Begin the conversation</p>
              <p className="mt-1 text-sm text-muted-foreground">{activeIsDm ? "Start with salaam — your message goes only to this person." : "Say salaam to the group and start the discussion."}</p>
            </div>}
            <div className="mx-auto flex max-w-3xl flex-col">
              {rows.map(r => {
                if (r.kind === "day") return <div key={r.key} className="sticky top-1 z-[1] my-3 flex justify-center"><span className="rounded-full bg-card/95 px-3.5 py-1 text-[11px] font-medium text-muted-foreground shadow-sm ring-1 ring-border">{r.label}</span></div>;
                const { m, first, last } = r;
                const mine = m.user_id === user?.id;
                const prof = profiles[m.user_id];
                const sender = prof?.full_name || "Member";
                const selected = selectedMsg === m.id;
                const showName = !mine && !activeIsDm && first;
                const bubbleShape = mine ? `rounded-2xl ${last ? "rounded-br-md" : ""} ${first ? "" : "rounded-tr-lg"}` : `rounded-2xl ${last ? "rounded-bl-md" : ""} ${first ? "" : "rounded-tl-lg"}`;
                const isMedia = m.content_type === "image";
                return <div key={r.key} className={`group flex items-end gap-2 ${mine ? "justify-end" : "justify-start"} ${first ? "mt-3" : "mt-0.5"}`}>
                  {!mine && !activeIsDm && (last ? <Avatar name={sender} url={prof?.avatar_url} size={30}/> : <span className="w-[30px] shrink-0"/>)}
                  <div
                    onTouchStart={e => {
                      const t = e.touches[0]; touchStart.current = { x: t.clientX, y: t.clientY };
                      if (longPressTimer.current) clearTimeout(longPressTimer.current);
                      longPressTimer.current = setTimeout(() => { setSelectedMsg(m.id); longPressTimer.current = null; }, 520);
                    }}
                    onTouchMove={e => {
                      if (!touchStart.current) return;
                      const t = e.touches[0];
                      if (Math.abs(t.clientX - touchStart.current.x) > 10 || Math.abs(t.clientY - touchStart.current.y) > 10) {
                        if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null; }
                      }
                    }}
                    onTouchEnd={e => {
                      if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null; }
                      if (touchStart.current && e.changedTouches[0].clientX - touchStart.current.x > 72 && Math.abs(e.changedTouches[0].clientY - touchStart.current.y) < 48) {
                        setReplyTo(m); setEditing(null); setSelectedMsg(null); textRef.current?.focus();
                      }
                      touchStart.current = null;
                    }}
                    onTouchCancel={() => { if (longPressTimer.current) clearTimeout(longPressTimer.current); touchStart.current = null; }}
                    onContextMenu={e => { e.preventDefault(); setSelectedMsg(m.id); }}
                    onClick={e => { e.stopPropagation(); setSelectedMsg(selected ? null : m.id); }}
                    className={`majlis-pop relative max-w-[82%] cursor-pointer sm:max-w-[70%] ${isMedia ? "p-1" : "px-3.5 py-2"} ${bubbleShape} ${mine ? "bg-primary text-primary-foreground shadow-sm" : "bg-card text-card-foreground shadow-sm ring-1 ring-border/70"}`}>
                    <div className={`absolute top-0 z-10 flex -translate-y-1/2 items-center gap-0.5 rounded-full border bg-card p-1 text-foreground shadow-lg transition-opacity ${mine ? "right-2" : "left-2"} ${selected ? "opacity-100" : "pointer-events-none opacity-0 md:group-hover:pointer-events-auto md:group-hover:opacity-100"}`} onClick={e => e.stopPropagation()}>
                      <button onClick={() => { setReplyTo(m); setEditing(null); setSelectedMsg(null); textRef.current?.focus(); }} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-accent" aria-label="Reply" title="Reply"><Reply size={15}/></button>
                      {mine && m.content_type === "text" && <button onClick={() => { setEditing(m); setDraft(m.text || ""); setReplyTo(null); setSelectedMsg(null); textRef.current?.focus(); }} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-accent" aria-label="Edit" title="Edit"><Pencil size={14}/></button>}
                      <button onClick={() => { setDeleteTarget(m); setSelectedMsg(null); }} className="flex h-8 w-8 items-center justify-center rounded-full text-destructive hover:bg-destructive/10" aria-label="Delete" title="Delete"><Trash2 size={14}/></button>
                    </div>
                    {showName && <div dir="auto" className="mb-0.5 text-[12px] font-semibold" style={{ color: `hsl(${PALETTE[hash(sender) % PALETTE.length][1]})` }}>{sender}</div>}
                    {m.reply_to_id && <div dir="auto" className={`mb-1.5 rounded-lg border-l-[3px] px-2.5 py-1.5 text-xs ${mine ? "border-gold bg-white/10 text-primary-foreground/85" : "border-primary bg-muted text-muted-foreground"}`}>{m.reply_preview || "Replied to a message"}</div>}
                    {isMedia && m.media_path && <MajlisMedia path={m.media_path} image/>}
                    {m.content_type === "file" && (m.media_path ? <MajlisMedia path={m.media_path} label={m.text} mine={mine}/> : <span className="text-sm">{m.text || "File"}</span>)}{m.content_type === "audio" && m.media_path && <div className="flex flex-col gap-1"><MajlisMedia path={m.media_path} audio/><span className="text-[10px] opacity-70">Voice note{m.audio_duration_ms ? " · " + Math.round(m.audio_duration_ms / 1000) + " sec" : ""}</span></div>}
                    {m.content_type === "text" && <p dir="auto" className="whitespace-pre-wrap break-words text-[15px] leading-relaxed [unicode-bidi:plaintext]">{m.text}</p>}
                    <div className={`flex items-center justify-end gap-1 text-[10.5px] tabular-nums ${isMedia ? "absolute bottom-2 right-3 rounded-full bg-black/45 px-2 py-0.5 text-white" : "-mb-0.5 mt-0.5"} ${!isMedia && (mine ? "text-primary-foreground/65" : "text-muted-foreground")}`}>
                      <span>{fmtTime(m.created_at)}</span>{mine && <button type="button" onClick={e => { e.stopPropagation(); void openMessageInfo(m); }} title="Message info" aria-label="Message info" className="inline-flex items-center">{(m.seen_by?.length || 0) > 0 ? <CheckCheck size={14} className="text-emerald-400"/> : (m.delivered_to?.length || 0) > 0 ? <CheckCheck size={14} className="text-current opacity-70"/> : <Check size={14} className="text-current opacity-70"/>}</button>}
                    </div>
                  </div>
                </div>;
              })}
              <div ref={bottomRef}/>
            </div>
            {showJump && <button onClick={e => { e.stopPropagation(); bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }} className="sticky bottom-2 ml-auto mt-2 flex h-10 w-10 items-center justify-center rounded-full bg-card text-foreground shadow-lg ring-1 ring-border hover:bg-accent" aria-label="Jump to latest message"><ArrowDown size={18}/></button>}
          </section>

          {(replyTo || editing) && <div className="flex items-center gap-3 border-t bg-card px-4 py-2.5">
            <span className={`h-9 w-1 shrink-0 rounded-full ${editing ? "bg-gold" : "bg-primary"}`}/>
            <div className="min-w-0 flex-1 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-primary">{editing ? <><Pencil size={12}/>Editing message</> : <><Reply size={12}/>Replying to {replyTo!.user_id === user?.id ? "yourself" : profiles[replyTo!.user_id]?.full_name || "member"}</>}</div>
              <div dir="auto" className="truncate text-muted-foreground">{(editing || replyTo)!.text || "Attachment"}</div>
            </div>
            <button onClick={() => { setReplyTo(null); setEditing(null); setDraft(""); }} className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-accent" aria-label="Cancel"><X size={16}/></button>
          </div>}

          <form onSubmit={e => { e.preventDefault(); void sendText(); }} className="border-t bg-card px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
            <input ref={fileRef} type="file" accept="image/*,.pdf,.doc,.docx,.txt" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void uploadFile(f); e.currentTarget.value = ""; }}/>
            {mentionQuery !== null && mentionCandidates.length > 0 && <div className="mx-auto mb-2 max-w-3xl overflow-hidden rounded-2xl border bg-popover p-1 shadow-xl">
              {mentionCandidates.map(person => <button type="button" key={person.user_id} onMouseDown={e => e.preventDefault()} onClick={() => insertMention(person)} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-accent">
                <Avatar name={person.full_name || "Member"} url={person.avatar_url} size={32}/>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{person.full_name || person.full_name_ar || "Member"}</span><span className="text-xs text-primary">Mention</span>
              </button>)}
            </div>}
            <div className="flex items-end gap-2">
              <div className="flex min-w-0 flex-1 items-end rounded-[26px] border bg-background pl-1 pr-3 transition focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/15">
                <button type="button" onClick={() => fileRef.current?.click()} disabled={fileBusy} className="mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-accent hover:text-primary disabled:opacity-50" aria-label="Attach file">{fileBusy ? <Loader2 size={18} className="animate-spin"/> : <Paperclip size={19}/>}</button><button type="button" onClick={recording ? stopVoiceRecording : () => void startVoiceRecording()} disabled={fileBusy || sending} className={`mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${recording ? "bg-destructive text-white" : "text-muted-foreground hover:bg-accent hover:text-primary"}`} aria-label={recording ? "Stop voice recording" : "Record voice note"} title={recording ? `Stop recording · ${recordSeconds}s` : "Voice note"}>{recording ? <Square size={17} fill="currentColor"/> : <Mic size={19}/>}</button>
                <textarea ref={textRef} dir="auto" value={draft} onChange={e => { const value = e.target.value; setDraft(value); const match = value.match(/(?:^|\\s)@([^\\s@]*)$/); setMentionQuery(match ? match[1] : null); }} onKeyDown={e => { if (e.key === "Escape") setMentionQuery(null); if (e.key === "Enter" && !e.shiftKey && messengerSettings.enterToSend) { e.preventDefault(); void sendText(); } }} rows={1} placeholder={editing ? "Update your message…" : "Write a message…"} className="max-h-32 min-h-12 flex-1 resize-none bg-transparent px-2 py-3 text-[15px] leading-6 outline-none placeholder:text-muted-foreground"/>
              </div>
              <button type="submit" disabled={!draft.trim() || sending} className="mb-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-premium transition enabled:hover:scale-105 enabled:active:scale-95 disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none" aria-label={editing ? "Save message" : "Send message"}>{sending ? <Loader2 size={19} className="animate-spin"/> : editing ? <Check size={20}/> : <Send size={19} className="-ml-0.5"/>}</button>
            </div>
            {recording && <p className="mt-2 px-3 text-xs font-medium text-destructive">Recording voice note · {recordSeconds}s · Tap stop to send</p>}{fileBusy && <p className="mt-2 px-3 text-xs text-muted-foreground">Uploading attachment…</p>}
          </form>
        </> : <div className="hidden flex-1 flex-col items-center justify-center px-6 text-center md:flex" style={{ backgroundImage: "radial-gradient(ellipse at 20% 15%, rgba(200,169,81,.12), transparent 40%), radial-gradient(ellipse at 80% 85%, rgba(21,94,69,.08), transparent 42%), repeating-linear-gradient(45deg, rgba(21,94,69,.03) 0 1px, transparent 1px 20px), repeating-linear-gradient(-45deg, rgba(200,169,81,.03) 0 1px, transparent 1px 20px)" }}>
          <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-[30%] bg-primary text-primary-foreground shadow-premium-lg"><MessageCircle size={34}/></div>
          <h2 className="font-display text-2xl font-semibold">Welcome to Al-Majlis</h2>
          <p lang="ar" dir="rtl" className="mt-1 font-arabic text-xl text-gold">مَرْحَبًا</p>
          <p className="mt-3 max-w-sm text-sm text-muted-foreground">Choose a conversation or start a new one. Keep discussions focused on learning and community.</p>
          <button onClick={openPeople} className="mt-6 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-premium hover:opacity-90">Start a conversation</button>
        </div>}
      </main>
    </div>

    <CreateChannelDialog open={newDialog} onOpenChange={setNewDialog} mode="group" onCreated={async id => { setNewDialog(false); await loadChannels(); setActiveId(id); setMobileChat(true); }}/>

    {newConversationOpen && <div className="fixed inset-0 z-[65] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center" onClick={() => setNewConversationOpen(false)}>
      <section role="dialog" aria-modal="true" aria-label="Start a new conversation" className="w-full max-w-sm rounded-[26px] bg-background p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><div><h3 className="font-display text-lg font-semibold">New conversation</h3><p className="text-xs text-muted-foreground">Choose how you want to start</p></div><button onClick={() => setNewConversationOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-accent" aria-label="Close"><X size={18}/></button></div>
        <button onClick={() => { setNewConversationOpen(false); void openPeople(); }} className="flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition hover:bg-accent"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><MessageCircle size={21}/></span><span><span className="block text-sm font-semibold">New chat</span><span className="block text-xs text-muted-foreground">Start a private conversation with a member</span></span></button>
        <button onClick={() => { setNewConversationOpen(false); setNewDialog(true); }} className="mt-3 flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition hover:bg-accent"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold/15 text-gold"><Users size={21}/></span><span><span className="block text-sm font-semibold">Create group</span><span className="block text-xs text-muted-foreground">Bring members together in a group</span></span></button>
      </section>
    </div>}

    {/* ───────── New conversation sheet ───────── */}
    {settingsOpen && <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setSettingsOpen(false)}>
      <section role="dialog" aria-modal="true" aria-label="Messenger settings" className="w-full max-w-md rounded-t-[28px] bg-background p-5 shadow-2xl sm:rounded-[28px]" onClick={e => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><div><h3 className="font-display text-xl font-semibold">Messenger settings</h3><p className="text-xs text-muted-foreground">Set how Al-Majlis works for you</p></div><button onClick={() => setSettingsOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-accent" aria-label="Close settings"><X size={18}/></button></div>
        <div className="divide-y">
          {([
            ["previews", "Message previews", "Show the latest message in the conversation list"],
            ["enterToSend", "Enter to send", "Press Enter to send; Shift + Enter for a new line"],
            ["compact", "Compact conversation list", "Use smaller conversation rows"]
          ] as const).map(([key, title, desc]) => <label key={key} className="flex cursor-pointer items-center justify-between gap-4 py-3">
            <span className="min-w-0"><span className="block text-sm font-medium">{title}</span><span className="block text-xs text-muted-foreground">{desc}</span></span>
            <input type="checkbox" checked={messengerSettings[key]} onChange={e => void saveMessengerSettings({ ...messengerSettings, [key]: e.target.checked })} className="h-5 w-5 shrink-0 accent-primary"/>
          </label>)}
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">Your preferences are saved to your account.</p>
      </section>
    </div>}

    {groupInfoOpen && active && !activeIsDm && <div className="fixed inset-0 z-[95] bg-background"><GroupInfoPanel channel={active} onClose={() => setGroupInfoOpen(false)} canModerate={canModerate} memberCount={active.member_count || 0} onEditName={() => toast({ title: "Group editing", description: "Use the group settings to update details." })} onAvatarClick={() => {}} onDeleteGroup={async () => { if (!canModerate) return; const { error } = await supabase.from("chat_channels" as any).delete().eq("id", active.id); if (error) { toast({ title: "Could not delete group", description: error.message, variant: "destructive" }); return; } setGroupInfoOpen(false); setActiveId(null); setMobileChat(false); void loadChannels(); }} onLeaveGroup={async () => { const { error } = await supabase.from("chat_members" as any).delete().eq("channel_id", active.id).eq("user_id", user?.id); if (error) { toast({ title: "Could not leave group", description: error.message, variant: "destructive" }); return; } setGroupInfoOpen(false); setActiveId(null); setMobileChat(false); void loadChannels(); }} onMemberClick={(member: any) => { toast({ title: member.full_name || "Group member", description: member.email || member.level || "Group member" }); }}/></div>}
    {messageInfo && <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center" onClick={() => setMessageInfo(null)}>
      <section role="dialog" aria-modal="true" aria-label="Message information" className="w-full max-w-sm rounded-[26px] bg-background p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h3 className="font-display text-lg font-semibold">Message info</h3><button onClick={() => setMessageInfo(null)} className="rounded-full p-2 hover:bg-accent" aria-label="Close"><X size={18}/></button></div>
        <p className="mt-2 rounded-xl bg-muted p-3 text-sm">{messageInfo.text || (messageInfo.content_type === "audio" ? "Voice message" : "Attachment")}</p>
        <div className="mt-4"><h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary"><CheckCheck size={16}/> Read by ({messageInfo.seen_by?.length || 0})</h4>
          {(messageInfo.seen_by || []).map(id => <div key={id} className="flex items-center gap-2 py-1.5"><Avatar name={infoProfiles[id]?.full_name || "Member"} url={infoProfiles[id]?.avatar_url} size={30}/><span className="text-sm">{infoProfiles[id]?.full_name || "Member"}</span><span className="ml-auto text-xs text-sky-600">Read</span></div>)}
          {!(messageInfo.seen_by || []).length && <p className="text-xs text-muted-foreground">No read receipts yet.</p>}
        </div>
        <div className="mt-4"><h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><CheckCheck size={16}/> Delivered to ({messageInfo.delivered_to?.length || 0})</h4>
          {(messageInfo.delivered_to || []).filter(id => !(messageInfo.seen_by || []).includes(id)).map(id => <div key={id} className="flex items-center gap-2 py-1.5"><Avatar name={infoProfiles[id]?.full_name || "Member"} url={infoProfiles[id]?.avatar_url} size={30}/><span className="text-sm">{infoProfiles[id]?.full_name || "Member"}</span><span className="ml-auto text-xs text-muted-foreground">Delivered</span></div>)}
          {!(messageInfo.delivered_to || []).length && <p className="text-xs text-muted-foreground">No delivery receipts yet.</p>}
        </div>
      </section>
    </div>}
    {deleteTarget && <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center" onClick={() => setDeleteTarget(null)}>
      <section role="dialog" aria-modal="true" aria-label="Delete message" className="w-full max-w-sm rounded-[26px] bg-background p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
        <h3 className="font-display text-lg font-semibold">Delete message?</h3>
        <p className="mt-1 text-sm text-muted-foreground">Choose whether to remove this message only from your view or for everyone in the conversation.</p>
        <button onClick={() => void removeMessage(deleteTarget, "me")} className="mt-4 flex w-full items-center justify-center rounded-xl border px-4 py-3 text-sm font-medium hover:bg-accent">Delete for me</button>
        {(deleteTarget.user_id === user?.id || canModerate) && <button onClick={() => void removeMessage(deleteTarget, "everyone")} className="mt-2 flex w-full items-center justify-center rounded-xl bg-destructive px-4 py-3 text-sm font-semibold text-destructive-foreground hover:opacity-90">Delete for everyone</button>}
        <button onClick={() => setDeleteTarget(null)} className="mt-2 w-full rounded-xl px-4 py-2.5 text-sm text-muted-foreground hover:bg-accent">Cancel</button>
      </section>
    </div>}
    {showMajlisLive && <MajlisLive onClose={() => setShowMajlisLive(false)} isPrivileged={!!canModerate} />}
    {peopleOpen && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => setPeopleOpen(false)}>
      <div role="dialog" aria-label="New conversation" className="majlis-pop flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-background shadow-2xl sm:rounded-[28px]" onClick={e => e.stopPropagation()}>
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-border sm:hidden"/>
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <div><h3 className="font-display text-xl font-semibold">New conversation</h3><p className="text-xs text-muted-foreground">Choose a person to message privately</p></div>
          <button onClick={() => setPeopleOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-accent" aria-label="Close"><X size={18}/></button>
        </div>
        <div className="px-4 pb-2 pt-2"><div className="flex items-center gap-2 rounded-2xl bg-muted px-3.5"><Search size={16} className="text-muted-foreground"/><input autoFocus value={peopleQuery} onChange={e => setPeopleQuery(e.target.value)} placeholder="Search people" className="h-11 w-full bg-transparent text-sm outline-none"/></div></div>
        <div className="overflow-y-auto px-2 pb-[max(.75rem,env(safe-area-inset-bottom))]">
          {peopleFiltered.map(p => <button key={p.user_id} onClick={() => void startDirect(p)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-accent">
            <Avatar name={p.full_name || "Member"} url={p.avatar_url} size={44}/>
            <div className="min-w-0 flex-1"><div dir="auto" className="truncate text-sm font-medium">{p.full_name || "Member"}</div><div className="truncate text-xs text-muted-foreground">{p.level || "Tahleem Academy"}</div></div>
            <MessageCircle size={17} className="text-primary"/>
          </button>)}
          {!peopleFiltered.length && <p className="p-8 text-center text-sm text-muted-foreground">No people found.</p>}
        </div>
      </div>
    </div>}
  </div>;
};

export default AlMajlis;
