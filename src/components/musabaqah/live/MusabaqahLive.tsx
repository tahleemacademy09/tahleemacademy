/*
  src/pages/live/MusabaqahLive.tsx
  ─────────────────────────────────────────────────────────────
  ONE live room for the Qur'an AND the General Subject Musabaqah.

    /musabaqah/general/:id/exam     (the URL every "Go live" / "Join" link already uses)

  Three roles, one screen, chosen automatically:
    • HOST        admin / teacher / assigned judge  → big "what to do next" button
    • CONTESTANT  an admitted participant           → sees their turn, question and timer
    • SPECTATOR   anyone else who is signed in      → watches: video, question, timer, scores

  The whole competition happens in one flow:
    start → (countdown) → call contestant → pick question → start timer → score → next
          → round finished → choose who goes through → (countdown) → … → final
          → announce results → release results & leaderboard → end

  Data: the same tables/RPCs as before (gm_call_participant, gm_start_question_timer,
  gm_stop_question, gm_send_signal, scores/answers). Rounds live in
  events.category_targets (see src/lib/musabaqahTournament.ts). Spectators only read the
  event row, which is public to signed-in users — nothing private is exposed.

  The previous room is kept at /musabaqah/general/:id/exam-classic as a fallback.
*/
import { createPortal } from "react-dom";

function playRoomAlertTone() {
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx(); const osc = ctx.createOscillator(); const gain = ctx.createGain();
    osc.type = "sine"; osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.02); gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.24);
    osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.25); osc.onended = () => void ctx.close();
  } catch { /* browsers may block sound until the user interacts */ }
}
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// Phones only allow sound after the person has touched the screen once, so one audio
// context is opened on the first touch and reused for the time's-up buzzer.
let buzzerCtx: any = null;
function unlockBuzzer() {
  try {
    const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    buzzerCtx = buzzerCtx || new AudioCtx();
    if (buzzerCtx.state !== "running") void buzzerCtx.resume();
    return buzzerCtx;
  } catch { return null; }
}
function playTimeUpBuzzer() {
  const ctx = unlockBuzzer();
  if (!ctx) return;
  try {
    [0, 0.4, 0.8].forEach((at, i) => {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      const start = ctx.currentTime + at, length = i === 2 ? 0.7 : 0.28;
      osc.type = "square"; osc.frequency.value = 440;
      gain.gain.setValueAtTime(0.0001, start); gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.setValueAtTime(0.18, start + length - 0.05); gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      osc.connect(gain); gain.connect(ctx.destination); osc.start(start); osc.stop(start + length);
    });
  } catch { /* sound unavailable: the screen message still shows */ }
}
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, Check, ChevronRight, Dices, Eye, Flag, Loader2, Mic, Play, Square, Trophy, Users, Video, Menu, BookOpen,
  AlertTriangle, Radio, UserPlus, Medal, MessageCircle, Send, X, ListOrdered, Hand,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { ACCENT } from "@/components/musabaqah/MusabaqahKit";
import LiveVideo from "@/components/musabaqah/live/LiveVideo";
import { CupFixtures, RoundLeaderboard } from "@/components/musabaqah/live/RoundFixtures";
import MicList, { type MicStatus, type RoomPerson } from "@/components/musabaqah/live/MicList";
import RoadToFinal from "@/components/musabaqah/live/RoadToFinal";
import { BreakScreen, Ceremony, CountdownOverlay, GOLD, QuestionCard, StandingsList, TimerBlock, mmss } from "@/components/musabaqah/live/liveParts";
import { readQuranSettings, suggestQuranScore } from "@/lib/quranMusabaqah";
import { getAyahPage, getSurahText } from "@/lib/quranTextApi";
import { startBackgroundAudio, stopBackgroundAudio, setWakeLockActive } from "@/hooks/useBackgroundAudio";
import { startForegroundService, stopForegroundService } from "@/hooks/useForegroundService";
import PrintedMushafPage from "@/components/quran/PrintedMushafPage";
import { readSubjectSettings, suggestSubjectScore } from "@/lib/subjectMusabaqah";
import {
  EMPTY_LIVE, buildFinalRanking, rankIds, readLive, remainingSeconds, roundScores, scoreInRound,
  stageRange, stagesDoneInRound, suggestAdvancers, tournamentFor,
  type PublicStanding, type RoundResult, type TournamentLive,
} from "@/lib/musabaqahTournament";

const two = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso); if (isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};

type Tab = "live" | "road" | "table" | "queue";
const NOT_LIVE = ["draft", "registration_open", "registration_closed"];

export default function MusabaqahLive() {
  const { id: eventId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const isStaff = hasRole("admin") || hasRole("teacher");

  const [event, setEvent] = useState<any>(null);
  const [stages, setStages] = useState<any[]>([]);
  const [judgeRow, setJudgeRow] = useState(false);
  const [loading, setLoading] = useState(true);
  const [roster, setRoster] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [answers, setAnswers] = useState<any[]>([]);
  const [mine, setMine] = useState<any>(null);
  const [tab, setTab] = useState<Tab>("live");
  const [videoOn, setVideoOn] = useState(true);
  const [viewers, setViewers] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState<string | null>(null);
  const [minor, setMinor] = useState(0);
  const [majorLocal, setMajorLocal] = useState(0);
  const [scoreDraft, setScoreDraft] = useState({ score: "", correctness: "correct" });
  const [advSel, setAdvSel] = useState<Set<string>>(new Set());
  const [flash, setFlash] = useState<"error" | "stop" | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const [myAnswers, setMyAnswers] = useState<any[]>([]);
  const [pickRows, setPickRows] = useState<{ key: string; rows: any[] } | null>(null);
  const [myPickNo, setMyPickNo] = useState<number | null>(null);
  const [myPickedQuestion, setMyPickedQuestion] = useState<any>(null);
  const [hostTiles, setHostTiles] = useState(false);
  const [advWhen, setAdvWhen] = useState("");
  const [showGrade, setShowGrade] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [people, setPeople] = useState<RoomPerson[]>([]);
  const [mics, setMics] = useState<Record<string, MicStatus>>({});
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [settings, setSettings] = useState<{ seconds: Record<string, string>; marks: Record<string, string> } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMsgs, setChatMsgs] = useState<any[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatRead, setChatRead] = useState(0);
  const [roomNotice, setRoomNotice] = useState<any>(null);
  const roomNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mushafOpen, setMushafOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const [mushafPage, setMushafPage] = useState<number | null>(null);
  const [speechTracking, setSpeechTracking] = useState<"off" | "listening" | "unsupported" | "error">("off");
  const speechRef = useRef<any>(null);
  const publishedVerseRef = useRef<string>("");
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [toRoom, setToRoom] = useState(true);
  const signalChannelRef = useRef<any>(null);
  const [mushafH, setMushafH] = useState(0);
  const mushafBox = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    setMushafH(el.clientHeight);
    new ResizeObserver(() => setMushafH(el.clientHeight)).observe(el);
  }, []);
  const [verse, setVerse] = useState<{ id: string; text: string } | null>(null);

  const offsetRef = useRef(0);
  const lastSeqRef = useRef<number | null>(null);
  const firstApplyRef = useRef(true);
  const initRef = useRef(false);
  const hostReloadRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applySeqRef = useRef(0);
  const updatedAtRef = useRef<string | null>(null);
  // Scores are queued on the phone first, then sent in order, so a tap is instant and nothing is lost.
  const scoreChainRef = useRef<Promise<void>>(Promise.resolve());
  const minorChainRef = useRef<Promise<void>>(Promise.resolve());
  const [dockLocked, setDockLocked] = useState(false);
  const pendingKey = `gm-pending-scores-${eventId}`;
  const memoryQueueRef = useRef<PendingScore[]>([]);
  const readPending = useCallback((): PendingScore[] => {
    try { return JSON.parse(localStorage.getItem(pendingKey) || "[]"); } catch { return memoryQueueRef.current; }
  }, [pendingKey]);
  const writePending = useCallback((list: PendingScore[]) => {
    memoryQueueRef.current = list;
    try { localStorage.setItem(pendingKey, JSON.stringify(list)); } catch { /* storage unavailable: kept in memory */ }
  }, [pendingKey]);

  const isHost = isStaff || judgeRow;

  /* ── tick ─────────────────────────────────────────────────────────── */
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);

  // Every screen counts down on the SERVER clock, so a phone with a wrong time still shows the same number.
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const sync = async () => {
      let best = Infinity, offset = 0;
      for (let i = 0; i < 3; i++) {
        const t0 = Date.now();
        const { data, error } = await (supabase as any).rpc("gm_server_time");
        const t1 = Date.now();
        if (error || !data) break;
        if (t1 - t0 < best) { best = t1 - t0; offset = new Date(data).getTime() - (t0 + t1) / 2; }
      }
      if (alive && best < Infinity) { offsetRef.current = offset; setNow(Date.now()); }
    };
    const onReturn = () => { if (document.visibilityState !== "hidden") void sync(); };
    void sync();
    const every = setInterval(sync, 60000);
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("online", onReturn);
    return () => { alive = false; clearInterval(every); document.removeEventListener("visibilitychange", onReturn); window.removeEventListener("online", onReturn); };
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── loading ──────────────────────────────────────────────────────── */
  const applyEvent = useCallback((row: any) => {
    if (!row) return;
    applySeqRef.current += 1;
    updatedAtRef.current = row.updated_at ?? null;
    setEvent(row);
    const sig = row.live_state?.signal;
    if (sig && sig.seq !== lastSeqRef.current) {
      if (!firstApplyRef.current) { setFlash(sig.kind === "stop" ? "stop" : "error"); setTimeout(() => setFlash(null), 2200); playRoomAlertTone(); }
      lastSeqRef.current = sig.seq;
    }
    firstApplyRef.current = false;
  }, []);

  const loadBase = useCallback(async () => {
    if (!eventId) return;
    const [{ data: ev }, { data: st }, { data: q }, { data: ans }] = await Promise.all([
      supabase.from("general_musabaqah_events").select("*").eq("id", eventId).maybeSingle(),
      supabase.from("general_musabaqah_stages").select("*").eq("event_id", eventId).order("stage_order"),
      supabase.from("general_musabaqah_questions").select("id,stage_id").eq("event_id", eventId).eq("status", "approved"),
      supabase.from("general_musabaqah_answers").select("id,participant_id,question_id,status").eq("event_id", eventId),
    ]);
    // While a score is still on its way, the server copy is older than what is on screen.
    if (!readPending().length) applyEvent(ev);
    if (st) setStages(st);
    // These are light rows: merge them so a late or repeated reload never strips the host's marks and scores.
    if (q) setQuestions(prev => mergeRows(prev, q));
    if (ans) setAnswers(prev => mergeRows(prev, withPending(ans, readPending())));
    if (user) {
      const { data: j } = await supabase.from("general_musabaqah_judges").select("id").eq("event_id", eventId).eq("user_id", user.id).maybeSingle();
      if (j) setJudgeRow(true);
    }
    setLoading(false);
  }, [eventId, user, applyEvent, readPending]);

  const loadHost = useCallback(async () => {
    if (!eventId) return null;
    const [p, q, a] = await Promise.all([
      supabase.from("general_musabaqah_participants").select("*").eq("event_id", eventId).order("queue_position", { ascending: true, nullsFirst: false }).order("created_at"),
      supabase.from("general_musabaqah_questions").select("*").eq("event_id", eventId).eq("status", "approved").order("created_at"),
      supabase.from("general_musabaqah_answers").select("id,participant_id,question_id,status,general_musabaqah_scores(score)").eq("event_id", eventId),
    ]);
    if (p.error || q.error || a.error) return null;
    const snap = { roster: (p.data as any[]) || [], questions: (q.data as any[]) || [], answers: withPending((a.data as any[]) || [], readPending()) };
    setRoster(snap.roster); setQuestions(snap.questions); setAnswers(snap.answers);
    return snap;
  }, [eventId, readPending]);

  const loadMine = useCallback(async () => {
    if (!eventId || !user) return;
    const { data, error } = await supabase.from("general_musabaqah_participants").select("*").eq("event_id", eventId).eq("user_id", user.id).maybeSingle();
    if (error) return;
    setMine(data || null);
    if (data?.id) {
      const { data: a } = await supabase.from("general_musabaqah_answers").select("id,question_id,status").eq("participant_id", data.id);
      setMyAnswers(a || []);
    }
  }, [eventId, user]);

  useEffect(() => { loadBase(); }, [loadBase]);
  useEffect(() => { if (isHost) loadHost(); else loadMine(); }, [isHost, loadHost, loadMine]);

  // Android/iOS can suspend the WebView and drop realtime while backgrounded.
  // Re-fetch the persisted room + participant snapshot on every return so the
  // displayed question, stage and absolute timer timestamp are never stale.
  useEffect(() => {
    const resync = () => {
      if (document.visibilityState === "hidden") return;
      setNow(Date.now());
      void loadBase();
      if (isHost) void loadHost();
      else void loadMine();
    };
    document.addEventListener("visibilitychange", resync);
    window.addEventListener("focus", resync);
    window.addEventListener("pageshow", resync);
    window.addEventListener("online", resync);
    return () => {
      document.removeEventListener("visibilitychange", resync);
      window.removeEventListener("focus", resync);
      window.removeEventListener("pageshow", resync);
      window.removeEventListener("online", resync);
    };
  }, [loadBase, loadHost, loadMine, isHost]);

  // Weak mobile networks can drop a realtime message: check every few seconds that nothing was missed.
  useEffect(() => {
    if (!eventId || !user) return;
    let running = false;
    const t = setInterval(async () => {
      if (running || document.visibilityState === "hidden" || readPending().length) return;
      running = true;
      try {
        const seq = applySeqRef.current;
        const { data: head } = await supabase.from("general_musabaqah_events").select("updated_at").eq("id", eventId).maybeSingle();
        if (!head || head.updated_at === updatedAtRef.current) return;
        const { data } = await supabase.from("general_musabaqah_events").select("*").eq("id", eventId).maybeSingle();
        if (!data || seq !== applySeqRef.current) return;
        applyEvent(data);
        if (isHost) void loadHost(); else void loadMine();
      } finally { running = false; }
    }, 4000);
    return () => clearInterval(t);
  }, [eventId, user, isHost, applyEvent, loadHost, loadMine, readPending]);

  /* ── realtime + presence ──────────────────────────────────────────── */
  useEffect(() => {
    if (!eventId || !user) return;
    const scheduleHost = () => {
      if (hostReloadRef.current) clearTimeout(hostReloadRef.current);
      hostReloadRef.current = setTimeout(() => {
        if (isHost) loadHost();
        else {
          loadMine();
          supabase.from("general_musabaqah_answers").select("id,participant_id,question_id,status").eq("event_id", eventId).then(({ data }) => setAnswers(data || []));
        }
      }, 250);
    };
    const ch = supabase.channel(`gm-live-${eventId}`, { config: { presence: { key: user.id } } })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "general_musabaqah_events", filter: `id=eq.${eventId}` }, (payload: any) => applyEvent(payload.new))
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_participants", filter: `event_id=eq.${eventId}` }, scheduleHost)
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_answers", filter: `event_id=eq.${eventId}` }, scheduleHost)
      .on("broadcast", { event: "gm_signal" }, ({ payload }: any) => {
        if (payload?.kind !== "error" && payload?.kind !== "stop") return;
        lastSeqRef.current = payload.seq; // the database copy of this signal must not flash twice
        setFlash(payload.kind);
        window.setTimeout(() => setFlash(null), 2200);
        playRoomAlertTone();
      })
      .on("presence", { event: "sync" }, () => { const here = Object.keys(ch.presenceState()); setViewers(here.length); setOnline(new Set(here)); })
      .subscribe(async (status: string) => { if (status === "SUBSCRIBED") { signalChannelRef.current = ch; await ch.track({ at: Date.now() }); } });
    return () => { if (hostReloadRef.current) clearTimeout(hostReloadRef.current); if (signalChannelRef.current === ch) signalChannelRef.current = null; supabase.removeChannel(ch); };
  }, [eventId, user, isHost, applyEvent, loadHost, loadMine]);

  /* ── microphones: ask → the judge allows ──────────────────────────── */
  const loadMics = useCallback(async () => {
    if (!eventId) return;
    const { data, error } = await (supabase as any).from("general_musabaqah_mics").select("user_id,status").eq("event_id", eventId);
    if (error) return;
    const next: Record<string, MicStatus> = {};
    (data || []).forEach((r: any) => { next[r.user_id] = r.status; });
    setMics(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [eventId]);
  const loadPeople = useCallback(async () => {
    if (!eventId || !user) return;
    const { data, error } = await (supabase as any).rpc("gm_room_people", { p_event_id: eventId });
    if (!error) setPeople(data || []);
  }, [eventId, user]);

  useEffect(() => {
    if (!eventId || !user) return;
    void loadMics();
    const ch = supabase.channel(`gm-mics-${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_mics" }, () => void loadMics())
      .subscribe();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") void loadMics(); }, 5000);
    return () => { clearInterval(t); supabase.removeChannel(ch); };
  }, [eventId, user, loadMics]);

  // Reload the names when the list is opened or someone new asks to speak.
  const requestKey = Object.keys(mics).sort().join();
  useEffect(() => { void loadPeople(); }, [loadPeople, peopleOpen, requestKey, isHost, mine?.id, online.size]);

  const myMic: MicStatus | undefined = user ? mics[user.id] : undefined;
  const prevMicRef = useRef<MicStatus | undefined>(undefined);
  useEffect(() => {
    const before = prevMicRef.current;
    prevMicRef.current = myMic;
    if (isHost || before === myMic) return;
    if (myMic === "allowed") toast({ title: "You can speak now", description: "Your microphone is on. Tap it to mute." });
    else if (before === "allowed") toast({ title: "Your microphone was turned off" });
  }, [myMic, isHost]); // eslint-disable-line react-hooks/exhaustive-deps

  const askMic = async () => {
    if (!user || !eventId) return;
    if (!mine) { toast({ title: "Only registered contestants can speak" }); return; }
    if (myMic === "requested") { toast({ title: "Waiting to be allowed to speak" }); return; }
    setMics(m => ({ ...m, [user.id]: "requested" }));
    const { error } = await (supabase as any).from("general_musabaqah_mics").insert({ event_id: eventId, user_id: user.id, status: "requested" });
    if (error && error.code !== "23505") { toast({ title: "Could not ask to speak", description: error.message, variant: "destructive" }); }
    else toast({ title: "Waiting to be allowed to speak", description: "The judge has to allow your microphone." });
    void loadMics();
  };
  const allowMic = async (userId: string) => {
    setMics(m => ({ ...m, [userId]: "allowed" }));
    const { error } = await (supabase as any).from("general_musabaqah_mics").upsert({ event_id: eventId, user_id: userId, status: "allowed", updated_at: new Date().toISOString() });
    if (error) toast({ title: "Could not allow the microphone", description: error.message, variant: "destructive" });
    void loadMics();
  };
  const muteMic = async (userId?: string) => {
    let query = (supabase as any).from("general_musabaqah_mics").delete().eq("event_id", eventId);
    if (userId) query = query.eq("user_id", userId);
    setMics(m => { if (!userId) return {}; const next = { ...m }; delete next[userId]; return next; });
    const { error } = await query;
    if (error) toast({ title: "Could not change the microphone", description: error.message, variant: "destructive" });
    void loadMics();
  };

  /* ── host chat (admins, teachers and judges only) ────────────────── */
  const chatKey = `gm-chat-read-${eventId}`;
  useEffect(() => {
    if (!eventId || !user) return;
    let alive = true;
    try { setChatRead(Number(localStorage.getItem(chatKey)) || 0); } catch { /* storage unavailable */ }
    const db: any = supabase;
    let query = db.from("general_musabaqah_chat_messages").select("*").eq("event_id", eventId);
    if (!isHost) query = query.eq("audience", "room");
    query.order("created_at", { ascending: true }).limit(200)
      .then(({ data }: any) => { if (alive && data) setChatMsgs(data); });
    const ch = db.channel(`gm-chat-${eventId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "general_musabaqah_chat_messages", filter: `event_id=eq.${eventId}` },
        (payload: any) => {
          const message = payload.new;
          setChatMsgs(m => (m.some(x => x.id === message.id) ? m : [...m, message]));
          if (message.user_id !== user.id && message.audience === "room") {
            setRoomNotice(message);
            if (roomNoticeTimer.current) clearTimeout(roomNoticeTimer.current);
            roomNoticeTimer.current = setTimeout(() => setRoomNotice(null), 2000);
          }
        })
      .subscribe();
    return () => { alive = false; if (roomNoticeTimer.current) clearTimeout(roomNoticeTimer.current); supabase.removeChannel(ch); };
  }, [isHost, eventId, user?.id, chatKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the chat is open everything counts as read.
  useEffect(() => {
    if (!chatOpen || !chatMsgs.length) return;
    const last = new Date(chatMsgs[chatMsgs.length - 1].created_at).getTime();
    if (last > chatRead) { setChatRead(last); try { localStorage.setItem(chatKey, String(last)); } catch { /* ignore */ } }
    chatEndRef.current?.scrollIntoView({ block: "end" });
  }, [chatOpen, chatMsgs, chatRead, chatKey]);

  const unread = chatMsgs.filter(m => m.user_id !== user?.id && new Date(m.created_at).getTime() > chatRead).length;

  const sendChat = async () => {
    const body = chatText.trim();
    if (!body || !user || !eventId) return;
    setChatText("");
    const name = (user.user_metadata as any)?.full_name || user.email || (isHost ? "Judge" : "Student");
    const { data, error } = await (supabase as any).from("general_musabaqah_chat_messages")
      .insert({ event_id: eventId, user_id: user.id, sender_name: name, body, ...(!isHost || toRoom ? { audience: "room" } : {}) }).select().single();
    if (error) { setChatText(body); toast({ title: "Message not sent", description: error.message, variant: "destructive" }); return; }
    if (data) setChatMsgs(m => (m.some(x => x.id === data.id) ? m : [...m, data]));
  };

  /* ── marks and timer settings (host) ───────────────────────────────── */
  const openSettings = () => {
    const current: Record<string, string> = {};
    const seconds: Record<string, string> = {};
    stages.forEach((s: any) => {
      seconds[s.id] = String(Number(s.time_limit_seconds) || Number(event?.question_time_seconds) || 60);
      const values = new Set(questions.filter((q: any) => q.stage_id === s.id).map((q: any) => Number(q.marks)));
      current[s.id] = values.size === 1 ? String([...values][0]) : "";
    });
    setSettings({ seconds, marks: current });
    setMenuOpen(false);
  };

  const saveSettings = async () => {
    if (!settings || !eventId) return;
    if (Object.values(settings.seconds).some(v => !(Number(v) >= 5))) { toast({ title: "Each timer must be at least 5 seconds", variant: "destructive" }); return; }
    setSavingSettings(true);
    try {
      const db: any = supabase;
      const times: Record<string, number> = {};
      for (const [stageId, value] of Object.entries(settings.seconds)) {
        const time = Math.round(Number(value));
        const { data, error } = await db.from("general_musabaqah_stages").update({ time_limit_seconds: time }).eq("id", stageId).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("Only an admin or teacher can change the timer.");
        times[stageId] = time;
      }
      const saved: Record<string, number> = {};
      for (const [stageId, value] of Object.entries(settings.marks)) {
        const marksValue = Number(value);
        if (!value || !(marksValue > 0)) continue;
        const { data, error: qError } = await db.from("general_musabaqah_questions").update({ marks: marksValue }).eq("event_id", eventId).eq("stage_id", stageId).select("id");
        if (qError) throw qError;
        if (!data?.length && questions.some((q: any) => q.stage_id === stageId)) throw new Error("Only an admin or teacher can change marks.");
        saved[stageId] = marksValue;
      }
      setQuestions((list: any[]) => list.map(q => (q.stage_id in saved ? { ...q, marks: saved[q.stage_id] } : q)));
      setStages((list: any[]) => list.map(s => (s.id in times ? { ...s, time_limit_seconds: times[s.id] } : s)));
      // Touching the event makes the server refresh the timer of a question already on screen.
      const { error: refreshError } = await db.from("general_musabaqah_events").update({ question_time_seconds: event?.question_time_seconds }).eq("id", eventId);
      if (refreshError) throw refreshError;
      setSettings(null);
      toast({ title: "Marks and timer saved" });
    } catch (e: any) {
      toast({ title: "Could not save", description: e?.message, variant: "destructive" });
    } finally {
      setSavingSettings(false);
    }
  };

  /* ── derived state ────────────────────────────────────────────────── */
  const ls = event?.live_state || {};
  const isQuran = /quran/i.test(String(event?.subject || ""));
  const quran = useMemo(() => (isQuran ? readQuranSettings(event) : null), [event, isQuran]);
  const subj = useMemo(() => (!isQuran ? readSubjectSettings(event) : null), [event, isQuran]);
  const accent = isQuran ? ACCENT.quran : ACCENT.subject;
  const t = useMemo(() => tournamentFor(event, stages.length), [event, stages.length]);
  const live: TournamentLive = useMemo(() => readLive(event), [event]);
  const liveRef = useRef<TournamentLive>(EMPTY_LIVE);
  liveRef.current = live;

  const stageIds = useMemo(() => stages.map((s: any) => s.id), [stages]);
  const qStage = useMemo(() => { const m: Record<string, string | null> = {}; questions.forEach(q => { m[q.id] = q.stage_id; }); return m; }, [questions]);
  const curRound = Math.min(live.round, t.rounds.length - 1);
  const round = t.rounds[curRound];
  const lastRound = curRound === t.rounds.length - 1;
  const status: string = event?.status || "draft";
  const started = !NOT_LIVE.includes(status);
  // Students watch the live room without tabs while the competition is running.
  const tabView: Tab = !isHost && status === "in_progress" ? "live" : tab;
  // Students get a chat button on the live screen; the menu only offers chat when that button is not there.
  const chatOutside = !isHost && started && !scheduled && ["in_progress", "paused"].includes(status) && tabView === "live";
  const menuUnread = chatOutside ? 0 : unread;
  const liveVisible = started && ["in_progress", "paused"].includes(status);
  const field: string[] = live.fields[String(curRound)] || [];
  const scheduled = status === "paused" && live.phase === "scheduled";

  const cdLeft = live.phase === "countdown" ? remainingSeconds(live.countdown_ends_at, offsetRef.current, now) : 0;
  const scheduledStartLeft = !started && event?.start_time
    ? remainingSeconds(event.start_time, offsetRef.current, now) : 0;
  const inCountdown = started && status !== "revealing" && status !== "completed" && live.phase === "countdown" && cdLeft > 0;

  const rs = useMemo(() => roundScores(t, stageIds, qStage, answers), [t, stageIds, qStage, answers]);
  const hostStandings: PublicStanding[] = useMemo(() => roster.map(p => ({
    id: p.id, name: p.participant_name, total: Number(p.total_score || 0), rounds: rs[p.id] || new Array(t.rounds.length).fill(0),
  })), [roster, rs, t.rounds.length]);
  const standings: PublicStanding[] = isHost ? hostStandings : live.standings;
  const sMap = useMemo(() => new Map(standings.map(s => [s.id, s])), [standings]);

  const doneIn = useCallback((pid: string, r = curRound) => {
    const participant = roster.find(p => p.id === pid);
    return stagesDoneInRound(t, r, stageIds, qStage, answers, pid, participant?.session_state?.skipped_stage_ids || []) >= t.rounds[r].stage_count;
  }, [t, curRound, stageIds, qStage, answers, roster]);
  const onStage = isHost ? roster.find(p => p.id === event?.current_participant_id) || null : null;
  const removed = (id: string) => ["disqualified", "no_show"].includes(roster.find(p => p.id === id)?.status);
  const queue = roster.filter(p => field.includes(p.id) && !removed(p.id) && !doneIn(p.id) && p.id !== event?.current_participant_id);
  const roundComplete = isHost && started && field.length > 0 && !event?.current_participant_id && field.every(id => removed(id) || doneIn(id));

  const [from, to] = stageRange(t, curRound);
  const activeStageIdx = useMemo(() => {
    if (!onStage) return -1;
    for (let i = from; i < to; i++) {
      const sid = stageIds[i];
      const has = answers.some(a => a.participant_id === onStage.id && a.status === "marked" && qStage[a.question_id] === sid);
      const skipped = (onStage.session_state?.skipped_stage_ids || []).includes(sid);
      if (!has && !skipped) return i;
    }
    return -1;
  }, [onStage, from, to, stageIds, answers, qStage]);
  const activeStage = activeStageIdx >= 0 ? stages[activeStageIdx] : null;
  const turnComplete = !!onStage && activeStageIdx === -1;

  const curQ = onStage?.current_question_id ? questions.find(q => q.id === onStage.current_question_id) || null : null;
  const answerRow = curQ && onStage ? answers.find(a => a.participant_id === onStage.id && a.question_id === curQ.id) : null;
  const scored = answerRow?.status === "marked";
  const usedSet = useMemo(() => new Set<string>([...(ls.used_question_ids || []), ...answers.map(a => a.question_id)]), [ls.used_question_ids, answers]);
  const tiles = activeStage ? questions.filter(q => q.stage_id === activeStage.id) : [];
  const freeTiles = tiles.filter(q => !usedSet.has(q.id));

  // What everyone sees comes from the server snapshot, so host, contestant and spectator agree.
  const stageName: string | null = event?.current_participant_id && ls.participant_id === event.current_participant_id ? ls.participant_name : null;
  const liveQ = stageName && ls.question ? ls.question : null;
  const studentPickedQuestion = !!mine && event?.current_participant_id === mine.id && mine?.current_question_id === myPickedQuestion?.id ? myPickedQuestion : null;
  const shownQuestion = liveQ || studentPickedQuestion;
  const liveQuranRef = String(shownQuestion?.source_reference || "").match(/(\d{1,3})\s*:\s*(\d{1,3})/);
  const calledVerse = liveQuranRef ? { surah: Number(liveQuranRef[1]), ayah: Number(liveQuranRef[2]) } : null;


  const isVerseQ = isQuran && ["recitation", "continuation"].includes(shownQuestion?.question_type);
  useEffect(() => {
    if (!isVerseQ || !calledVerse || !shownQuestion?.id) {
      setVerse(null);
      return;
    }
    let off = false;
    const id = shownQuestion.id, { surah, ayah } = calledVerse;
    // Never flash the abbreviated question text while the complete ayah is loading.
    setVerse({ id, text: "" });
    getSurahText(surah, false).then(all => {
      let text = all[ayah - 1]?.text || "";
      // The API puts the basmalah in front of ayah 1.
      if (ayah === 1 && surah !== 1 && surah !== 9) text = text.split(" ").slice(4).join(" ");
      if (!off) setVerse({ id, text });
    }).catch(() => { if (!off) setVerse({ id, text: "" }); });
    return () => { off = true; };
  }, [shownQuestion?.id, isVerseQ]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keeps the room audio playing when the phone is minimised or locked (same as the live classroom).
  const audioOn = videoOn && !!event?.room_code && ["in_progress", "paused", "revealing", "completed"].includes(event?.status);
  useEffect(() => {
    if (!audioOn) return;
    const title = event?.title || "Musabaqah";
    startBackgroundAudio(title);
    startForegroundService({ title: `🔴 ${title}`, body: "Tap to return to the competition" });
    setWakeLockActive(true);
    return () => { stopBackgroundAudio(); stopForegroundService(); };
  }, [audioOn]); // eslint-disable-line react-hooks/exhaustive-deps

  const duration = Number(liveQ?.time_limit_seconds) || Number(event?.question_time_seconds) || 60;
  let tState: "idle" | "running" | "stopped" | "up" = "idle";
  let tLeft = duration;
  let tOver = 0; // seconds since the clock reached zero
  if (liveQ) {
    if (ls.question_timer_started_at) {
      const baseRemaining = ls.timer_remaining_seconds == null ? duration : Math.min(duration, Math.max(0, Number(ls.timer_remaining_seconds)));
      const elapsed = (now + offsetRef.current - new Date(ls.question_timer_started_at).getTime()) / 1000;
      tLeft = Math.max(0, Math.min(baseRemaining, Math.ceil(baseRemaining - elapsed)));
      tState = tLeft <= 0 ? "up" : "running";
      tOver = Math.max(0, elapsed - baseRemaining);
    } else if (ls.stopped) { tLeft = Number(ls.timer_remaining_seconds ?? duration); tState = "stopped"; }
  }
  /* ── time's up: buzzer and message on every screen ────────────────── */
  const [timeUp, setTimeUp] = useState(false);
  const buzzedRef = useRef("");
  const timerKey = liveQ ? `${ls.participant_id}:${liveQ.id}` : "";
  useEffect(() => {
    window.addEventListener("pointerdown", unlockBuzzer);
    return () => window.removeEventListener("pointerdown", unlockBuzzer);
  }, []);
  useEffect(() => { setTimeUp(false); }, [timerKey]);
  useEffect(() => {
    // Someone who opens the room long after zero gets no late buzzer.
    if (tState !== "up" || !timerKey || tOver > 4 || buzzedRef.current === timerKey || event?.status !== "in_progress") return;
    buzzedRef.current = timerKey;
    setTimeUp(true);
    playTimeUpBuzzer();
    navigator.vibrate?.([300, 100, 300]);
  }, [tState, timerKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!timeUp) return;
    const t = setTimeout(() => setTimeUp(false), 3000);
    return () => clearTimeout(t);
  }, [timeUp]);

  const liveMarked = !!liveQ && Array.isArray(ls.marked_question_ids) && ls.marked_question_ids.includes(liveQ.id);
  const stageParticipantId = event?.current_participant_id || ls.participant_id;
  const snapshotIsCurrent = !!ls.participant_id && ls.participant_id === event?.current_participant_id;
  const finishedStages = new Set<string>(snapshotIsCurrent ? [...(ls.done_stage_ids || []), ...(ls.skipped_stage_ids || [])] : []);
  const stageProgress = stages.map((stage: any) => finishedStages.has(stage.id));
  const major = Math.max(Number(ls.mistakes || 0), majorLocal);
  const onStageStanding = ls.participant_id ? sMap.get(ls.participant_id) : null;
  const meOnStage = !!mine && event?.current_participant_id === mine.id;
  const displayedVerse = ls.mushaf_question_id === liveQ?.id && ls.mushaf_verse?.surah && ls.mushaf_verse?.ayah
    ? { surah: Number(ls.mushaf_verse.surah), ayah: Number(ls.mushaf_verse.ayah) }
    : calledVerse;


  const normalizeLiveArabic = (value: string) => value
    .replace(/[\u064B-\u065F\u0670\u0610-\u061A]/g, "")
    .replace(/[\u0671\u0622\u0623\u0625]/g, "ا")
    .replace(/[\u0649]/g, "ي").replace(/[\u0629]/g, "ه")
    .replace(/[\u06D6-\u06ED]/g, "").replace(/[^\u0621-\u064A\s]/g, " ")
    .replace(/\s+/g, " ").trim();
  useEffect(() => {
    if (!isQuran || !meOnStage || !calledVerse || !ls.question_timer_started_at || !eventId || !user?.id || status !== "in_progress") {
      setSpeechTracking("off");
      if (speechRef.current) { try { speechRef.current.stop(); } catch {} speechRef.current = null; }
      return;
    }
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) { setSpeechTracking("unsupported"); return; }
    let alive = true;
    let recognition: any;
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    let busy = false;
    let current = { ...calledVerse };
    let verses: any[] = [];
    let lastWrite = "";
    const publish = async (next: {surah:number;ayah:number}) => {
      const key = `${next.surah}:${next.ayah}`;
      if (!alive || key === lastWrite || !liveQ?.id) return;
      lastWrite = key;
      // Students cannot update the event row, so the verse goes through a checked RPC.
      const { error } = await supabase.rpc("gm_publish_mushaf_verse" as any, {
        p_event_id: eventId, p_question_id: liveQ.id, p_surah: next.surah, p_ayah: next.ayah,
      } as any);
      if (error) {
        lastWrite = "";
        console.warn("[musabaqah] live Mushaf sync could not publish verse", error.message);
      }
    };
    const loadVerses = async () => {
      try {
        const all = await getSurahText(current.surah, false);
        if (alive) verses = all;
      } catch { /* keep recognition alive; no false progress */ }
    };
    const matchTranscript = async (transcript: string) => {
      if (busy || !alive) return;
      const words = normalizeLiveArabic(transcript).split(" ").filter(Boolean).slice(-38);
      if (words.length < 3) return;
      if (!verses.length) await loadVerses();
      if (!verses.length) return;
      const candidates = verses.filter(v => v.ayah >= current.ayah && v.ayah <= current.ayah + 5);
      let best: any = null, bestScore = 0;
      for (const verse of candidates) {
        const expected = normalizeLiveArabic(verse.text).split(" ").filter(Boolean);
        if (!expected.length) continue;
        const matched = expected.filter((w: string) => words.some(g => g === w || (w.length >= 4 && g.length >= 4 && (w.startsWith(g.slice(0, 4)) || g.startsWith(w.slice(0, 4)))))).length;
        const score = matched / expected.length;
        if (score > bestScore) { bestScore = score; best = verse; }
      }
      if (best && best.ayah > current.ayah && bestScore >= 0.42) {
        busy = true;
        current = { surah: best.surah, ayah: best.ayah };
        await publish(current);
        busy = false;
      }
    };
    const start = () => {
      if (!alive) return;
      try {
        recognition = new SpeechRecognition();
        recognition.lang = "ar-SA";
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognition.onresult = (event: any) => {
          const transcript = Array.from({ length: event.results.length }, (_, i) => event.results[i]?.[0]?.transcript || "").join(" ");
          void matchTranscript(transcript);
        };
        recognition.onerror = (event: any) => {
          if (event?.error === "not-allowed" || event?.error === "service-not-allowed") setSpeechTracking("error");
        };
        recognition.onend = () => {
          if (!alive) return;
          restartTimer = setTimeout(start, 450);
        };
        recognition.start();
        speechRef.current = recognition;
        setSpeechTracking("listening");
      } catch { setSpeechTracking("error"); }
    };
    void loadVerses().then(() => { if (alive) start(); });
    return () => {
      alive = false;
      if (restartTimer) clearTimeout(restartTimer);
      try { recognition?.stop(); } catch {}
      if (speechRef.current === recognition) speechRef.current = null;
    };
  }, [isQuran, meOnStage, calledVerse?.surah, calledVerse?.ayah, eventId, user?.id, status]);

  useEffect(() => {
    let cancelled = false;
    setMushafPage(null);
    if (!calledVerse || !isQuran) return;
    getAyahPage(displayedVerse.surah, displayedVerse.ayah).then(page => { if (!cancelled) setMushafPage(page); });
    return () => { cancelled = true; };
  }, [liveQ?.id, displayedVerse?.surah, displayedVerse?.ayah, isQuran]);

  const contestantGender = String(ls.gender || onStage?.gender || mine?.gender || "").toLowerCase();
  const femaleContestant = ["female", "f", "woman", "girl"].includes(contestantGender);
  const marks = Number(curQ?.marks) || 0;
  const qNumber = curQ && activeStage ? tiles.findIndex(q => q.id === curQ.id) + 1 : null;

  const suggestion: number | null = curQ
    ? (isQuran && quran ? suggestQuranScore(marks, major, minor, quran).score : subj ? suggestSubjectScore(marks, major, subj).score : marks)
    : null;
  useEffect(() => {
    setMajorLocal(0); setShowAnswer(false); setShowGrade(false);
  }, [curQ?.id]);
  const savedMinor = curQ && onStage?.session_state?.minor?.question_id === curQ.id ? Number(onStage.session_state.minor.count) || 0 : 0;
  useEffect(() => { setMinor(savedMinor); }, [curQ?.id, savedMinor]);
  const minorShown = isHost ? minor : Number(ls.minor || 0);
  const changeMinor = (delta: number) => {
    if (!onStage || !curQ) return;
    const count = Math.max(0, minor + delta);
    const pid = onStage.id, qid = curQ.id;
    const session_state = { ...(onStage.session_state || {}), minor: { question_id: qid, count } };
    setMinor(count);
    setRoster(list => list.map(p => (p.id === pid ? { ...p, session_state } : p)));
    minorChainRef.current = minorChainRef.current.then(async () => {
      const { error } = await supabase.from("general_musabaqah_participants").update({ session_state }).eq("id", pid).eq("current_question_id", qid);
      if (error) toast({ title: "Minor mistake not synced", description: error.message, variant: "destructive" });
    });
  };

  // Major mistakes are persisted in the event log by gm_send_signal. Rehydrate
  // the count whenever the active question/contestant is restored (including
  // after Android backgrounds and recreates the WebView).
  useEffect(() => {
    if (!isHost || !eventId || !onStage?.id || !curQ?.id) return;
    let alive = true;
    const restoreMajorCount = async () => {
      const { count, error } = await supabase
        .from("general_musabaqah_event_log")
        .select("id", { count: "exact", head: true })
        .eq("event_id", eventId)
        .eq("participant_id", onStage.id)
        .eq("action_type", "error")
        .eq("metadata->>question_id", curQ.id);
      if (!alive) return;
      if (error) {
        console.warn("Could not restore major mistake count", error);
        return;
      }
      setMajorLocal(Number(count || 0));
    };
    void restoreMajorCount();
    const onReturn = () => {
      if (document.visibilityState !== "hidden") void restoreMajorCount();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("online", onReturn);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("online", onReturn);
    };
  }, [isHost, eventId, onStage?.id, curQ?.id]);

  useEffect(() => {
    if (suggestion === null) return;
    const c = suggestion >= marks ? "correct" : suggestion <= 0 ? "incorrect" : suggestion >= marks * 0.6 ? "partially_correct" : "partially_incorrect";
    setScoreDraft({ score: String(suggestion), correctness: c });
  }, [curQ?.id, major, minor, marks, suggestion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pre-select who goes through when a round finishes.
  const advanceRanked = useMemo(() => rankIds(field.map(id => sMap.get(id)).filter(Boolean) as PublicStanding[], s => scoreInRound(t, s.rounds, s.total, curRound)), [field, sMap, t, curRound]);
  const advSuggestion = useMemo(() => (round.advance ? suggestAdvancers(advanceRanked, s => scoreInRound(t, s.rounds, s.total, curRound), round.advance) : { ids: [], tie: 0 }), [advanceRanked, round.advance, t, curRound]);
  useEffect(() => {
    if (roundComplete && !lastRound) { setAdvSel(new Set(advSuggestion.ids)); setAdvWhen(toLocalInput(t.rounds[curRound + 1]?.starts_at)); }
  }, [roundComplete, curRound]); // eslint-disable-line react-hooks/exhaustive-deps

  // The contestant picks their OWN question number. The numbers are shuffled per turn (as before),
  // and stay fixed while they choose.
  const myMarkedCount = myAnswers.filter(a => a.status === "marked").length;
  useEffect(() => {
    if (!mine || !meOnStage || status !== "in_progress" || !mine.session_state?.pick_open || mine.current_question_id || liveQ || inCountdown) return;
    const key = `${mine.id}:${myMarkedCount}`;
    if (pickRows?.key === key) return;
    let cancelled = false;
    supabase.rpc("gm_pickable_questions", { p_participant_id: mine.id }).then(({ data, error }: any) => {
      if (cancelled) return;
      if (error) { toast({ title: "Could not load the question numbers", description: error.message, variant: "destructive" }); return; }
      setPickRows({ key, rows: (data as any[]) || [] });
    });
    return () => { cancelled = true; };
  }, [mine?.id, meOnStage, status, mine?.session_state?.pick_open, mine?.current_question_id, !!liveQ, inCountdown, myMarkedCount]); // eslint-disable-line react-hooks/exhaustive-deps
  const myActiveStageId = useMemo(() => {
    if (!pickRows) return null;
    const qs: Record<string, string | null> = {};
    pickRows.rows.forEach((r: any) => { qs[r.question_id] = r.stage_id; });
    for (let i = from; i < to; i++) {
      const sid = stageIds[i];
      if (!myAnswers.some(a => a.status === "marked" && qs[a.question_id] === sid) && !(mine?.session_state?.skipped_stage_ids || []).includes(sid)) return sid;
    }
    return null;
  }, [pickRows, myAnswers, from, to, stageIds, mine?.session_state?.skipped_stage_ids]);
  const myTiles = pickRows && myActiveStageId ? pickRows.rows.filter((r: any) => r.stage_id === myActiveStageId) : [];

  /* ── host plumbing ────────────────────────────────────────────────── */
  // Totals and standings publishing still running after a score was saved.
  const publishingRef = useRef<Promise<void>>(Promise.resolve());
  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await scoreChainRef.current;
      if (readPending().length) { void flushScores(); throw new Error("The last score is still being sent. Check your network and try again."); }
      await minorChainRef.current;
      await publishingRef.current;
      await fn();
      void loadBase();
    } catch (e: any) { toast({ title: "Something went wrong", description: e?.message || String(e), variant: "destructive" }); }
    setBusy(null);
  };
  const log = (action_type: string, description?: string, participant_id?: string | null, metadata?: any) =>
    supabase.from("general_musabaqah_event_log").insert({ event_id: eventId, participant_id: participant_id ?? null, action_type, description, metadata: metadata || {}, created_by: user?.id ?? null });

  const patchLive = async (patch: Partial<TournamentLive>) => {
    const { data: cur } = await supabase.from("general_musabaqah_events").select("category_targets").eq("id", eventId).single();
    const ct: any = { ...((cur as any)?.category_targets || {}) };
    ct.live = { ...EMPTY_LIVE, ...(ct.live || {}), ...patch };
    const { error } = await supabase.from("general_musabaqah_events").update({ category_targets: ct }).eq("id", eventId);
    if (error) throw error;
    setEvent((e: any) => (e ? { ...e, category_targets: ct } : e));
    return ct.live as TournamentLive;
  };

  /** Recomputes the public standings from fresh data and publishes them for everyone. */
  const refreshAndPublish = async (extra: Partial<TournamentLive> = {}) => {
    const snap = await loadHost();
    if (!snap) return;
    const qs: Record<string, string | null> = {}; snap.questions.forEach(q => { qs[q.id] = q.stage_id; });
    const rsNow = roundScores(t, stageIds, qs, snap.answers);
    const fields = extra.fields ?? liveRef.current.fields;
    const standingsNow: PublicStanding[] = snap.roster.map(p => ({
      id: p.id, name: p.participant_name, total: Number(p.total_score || 0), rounds: rsNow[p.id] || new Array(t.rounds.length).fill(0),
    }));
    const done: Record<string, string[]> = {};
    t.rounds.forEach((_, i) => {
      done[String(i)] = (fields[String(i)] || []).filter(pid => {
        const participant = snap.roster.find(p => p.id === pid);
        return stagesDoneInRound(t, i, stageIds, qs, snap.answers, pid, participant?.session_state?.skipped_stage_ids || []) >= t.rounds[i].stage_count;
      });
    });
    await patchLive({ standings: standingsNow, done, updated_at: new Date().toISOString(), ...extra });
  };

  const serverNow = () => Date.now() + offsetRef.current;

  // Competitions that were already running before rounds existed get their field set up once.
  useEffect(() => {
    if (!isHost || !event || initRef.current || !roster.length) return;
    if (["in_progress", "paused"].includes(status) && !live.fields[String(curRound)]) {
      initRef.current = true;
      run("init", async () => {
        const ids = roster.filter(p => !["disqualified", "no_show"].includes(p.status)).map(p => p.id);
        await refreshAndPublish({ round: 0, fields: { "0": ids } });
      });
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  // If the app was closed right after a score, publish the standings again when the host returns.
  const healedRef = useRef(false);
  useEffect(() => {
    if (healedRef.current || !isStaff || !roster.length || !stages.length || !["in_progress", "paused"].includes(status) || !live.fields[String(curRound)]) return;
    healedRef.current = true;
    publishingRef.current = publishingRef.current.then(() => refreshAndPublish()).catch(e => { console.warn("Standings not refreshed", e); });
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── saving scores ────────────────────────────────────────────────── */
  const flushScores = () => {
    scoreChainRef.current = scoreChainRef.current.then(async () => {
      let sent = false;
      for (let item = readPending()[0]; item; item = readPending()[0]) {
        const { error } = await (supabase as any).rpc("gm_save_score", item);
        // No error code (or an expired login) means it never reached the database: keep it and retry.
        if (error && (!error.code || /^PGRST3/.test(error.code))) return;
        writePending(readPending().slice(1));
        sent = true;
        if (error) toast({ title: "A score was NOT saved", description: error.message, variant: "destructive" });
      }
      if (!sent) return;
      publishingRef.current = publishingRef.current
        .then(async () => { await refreshAndPublish(); await loadBase(); })
        .catch((e: any) => { toast({ title: "Score saved, but the standings did not update", description: e?.message || String(e), variant: "destructive" }); });
    }).catch(e => { console.warn("Score not sent yet", e); });
    return scoreChainRef.current;
  };
  const flushRef = useRef(flushScores);
  flushRef.current = flushScores;
  useEffect(() => {
    // Waits for the stages so the standings can be rebuilt after a score left over from last time.
    if (!isHost || !stages.length) return;
    const retry = () => { if (readPending().length) void flushRef.current(); };
    retry();
    const t = setInterval(retry, 4000);
    window.addEventListener("online", retry);
    return () => { clearInterval(t); window.removeEventListener("online", retry); };
  }, [isHost, stages.length, readPending]);

  /** Puts a contestant on stage with the number tiles already open. */
  const putOnStage = async (p: any) => {
    const { error } = await supabase.rpc("gm_call_participant", { p_event_id: eventId!, p_participant_id: p.id });
    if (error) throw error;
    const { error: phaseError } = await supabase.from("general_musabaqah_participants").update({ session_state: { ...(p.session_state || {}), pick_open: true, stopped: false } }).eq("id", p.id);
    if (phaseError) throw phaseError;
  };

  /* ── host actions ─────────────────────────────────────────────────── */
  const startCompetition = () => run("start", async () => {
    const snap = await loadHost();
    const ids = (snap?.roster || []).filter(p => !["disqualified", "no_show"].includes(p.status)).map(p => p.id);
    if (!ids.length) throw new Error("No contestants have been admitted yet.");
    const cd = t.rounds[0].countdown_seconds;
    await refreshAndPublish({
      round: 0, fields: { "0": ids }, final_ranking: null, interlude: null,
      phase: cd > 0 ? "countdown" : "turns", countdown_seconds: cd,
      countdown_ends_at: cd > 0 ? new Date(serverNow() + cd * 1000).toISOString() : null,
    });
    const { data: changed, error } = await supabase.from("general_musabaqah_events").update({ status: "in_progress" })
      .eq("id", eventId).in("status", ["draft", "registration_open", "registration_closed"]).select("id");
    if (error) throw error;
    if (!changed?.length) return; // Another staff device already performed the scheduled transition.
    await log("competition_started", "Competition started automatically at its scheduled time");
    toast({ title: "The scheduled competition is live" });
  });

  // Only the staff device in the room performs the status transition. All viewers
  // independently display the same server-synchronised countdown.
  const autoStartAttemptRef = useRef(false);
  useEffect(() => {
    if (!isStaff || started || !event?.start_time || scheduledStartLeft > 0 || !roster.length || autoStartAttemptRef.current) return;
    autoStartAttemptRef.current = true;
    void startCompetition();
    const retry = window.setTimeout(() => { if (!started) autoStartAttemptRef.current = false; }, 12000);
    return () => window.clearTimeout(retry);
  }, [isStaff, started, event?.start_time, scheduledStartLeft, roster.length]);

  const skipCountdown = () => run("cd", async () => { await patchLive({ phase: "turns", countdown_ends_at: null }); });

  const callContestant = (p: any) => run("call", async () => {
    if (inCountdown) throw new Error("The countdown is still running.");
    await putOnStage(p);
    setTab("live");
    await loadHost();
  });

  const openPickNumbers = () => run("openpick", async () => {
    if (!onStage) return;
    const { error } = await supabase.from("general_musabaqah_participants").update({ session_state: { ...(onStage.session_state || {}), pick_open: true } }).eq("id", onStage.id);
    if (error) throw error;
    await loadHost();
    await loadMine();
  });

  const pickQuestion = (q: any) => run("pick", async () => {
    if (!onStage) return;
    // One database step: the question is either fully picked or not at all.
    const { error } = await (supabase as any).rpc("gm_judge_pick_question", { p_participant_id: onStage.id, p_question_id: q.id });
    await loadHost();
    if (error) throw error;
  });

  const randomQuestion = () => {
    if (!freeTiles.length) { toast({ title: "No questions left in this stage", variant: "destructive" }); return; }
    pickQuestion(freeTiles[Math.floor(Math.random() * freeTiles.length)]);
  };

  const startTimer = async () => {
    if (!onStage || busy) return;
    setBusy("timer");
    // The clock shows at once; the server time (the same for everyone) replaces it a moment later.
    setEvent((e: any) => (e?.live_state?.question_timer_started_at ? e : { ...e, live_state: { ...e.live_state, question_timer_started_at: new Date(serverNow()).toISOString(), stopped: false } }));
    try {
      await scoreChainRef.current;
      // Safe to repeat: the database never restarts a clock that is already running.
      const { error } = await supabase.rpc("gm_start_question_timer", { p_participant_id: onStage.id });
      if (error) throw error;
    } catch (e: any) {
      toast({ title: "Timer did not start", description: e?.message || String(e), variant: "destructive" });
    }
    await Promise.all([loadHost(), loadBase()]);
    setBusy(null);
  };
  const stopTimer = () => run("timer", async () => {
    if (!onStage) return;
    const { error } = await supabase.rpc("gm_stop_question", { p_participant_id: onStage.id });
    if (error) throw error;
    // Notify every device in the room immediately: visible STOP hand + audible alert.
    const seq = Date.now();
    lastSeqRef.current = seq;
    setFlash("stop");
    window.setTimeout(() => setFlash(null), 2200);
    playRoomAlertTone();
    void signalChannelRef.current?.send({ type: "broadcast", event: "gm_signal", payload: { kind: "stop", seq } });
    const { error: signalError } = await supabase.rpc("gm_send_signal", { p_event_id: eventId, p_kind: "stop", p_seq: seq });
    if (signalError) toast({ title: "Stop alert could not sync", description: signalError.message, variant: "destructive" });
  });
  const flagMistake = () => {
    setMajorLocal(m => m + 1);
    const seq = Date.now();
    setFlash("error"); window.setTimeout(() => setFlash(null), 1000);
    void signalChannelRef.current?.send({ type: "broadcast", event: "gm_signal", payload: { kind: "error", seq } });
    void supabase.rpc("gm_send_signal", { p_event_id: eventId, p_kind: "error", p_seq: seq }).then(({ error }) => {
      if (error) toast({ title: "Mistake alert could not sync", description: error.message, variant: "destructive" });
    });
  };

  const saveScore = () => {
    if (!onStage || !curQ || !user || busy) return;
    const n = Number(scoreDraft.score);
    if (scoreDraft.score === "" || isNaN(n) || n < 0 || n > marks) { toast({ title: `Score must be between 0 and ${marks}`, variant: "destructive" }); return; }
    const pid = onStage.id, qid = curQ.id;
    if (readPending().some(x => x.p_participant_id === pid && x.p_question_id === qid)) return;
    const marked = { participant_id: pid, question_id: qid, status: "marked" };
    const finish = stagesDoneInRound(t, curRound, stageIds, qStage, [...answers, marked], pid, onStage.session_state?.skipped_stage_ids || []) >= round.stage_count;
    // Last question of this contestant: the next one in the queue is called in the same step.
    const next = finish ? queue.find(p => !["completed", "finalized"].includes(p.status)) || null : null;
    writePending([...readPending(), {
      p_participant_id: pid, p_question_id: qid, p_score: n, p_correctness: scoreDraft.correctness,
      p_comment: major > 0 || minor > 0 ? `Mistakes: ${major} major${isQuran ? `, ${minor} minor` : ""}` : null,
      p_judge_name: (user.user_metadata as any)?.full_name || user.email || "Judge",
      p_finish_turn: finish, p_next_participant_id: next?.id ?? null,
    }]);

    // Update this screen now; the database confirms in the background.
    const cleared = { current_question_id: null, question_timer_started_at: null, timer_remaining_seconds: null };
    setAnswers((list: any[]) => list.map(a => (a.participant_id === pid && a.question_id === qid ? { ...a, status: "marked", general_musabaqah_scores: [{ score: n }] } : a)));
    setRoster(list => list.map(p => {
      if (p.id === pid) return { ...p, ...cleared, status: finish ? "waiting" : p.status, total_score: Number(p.total_score || 0) + n, session_state: { ...(p.session_state || {}), pick_open: !finish, stopped: false } };
      if (next && p.id === next.id) return { ...p, ...cleared, status: "in_progress", session_state: { ...(p.session_state || {}), pick_open: true, stopped: false } };
      return p;
    }));
    setEvent((e: any) => ({
      ...e,
      current_participant_id: finish ? next?.id ?? null : pid,
      live_state: {
        ...e.live_state, ...cleared, question: null, stopped: false, mistakes: 0, minor: 0,
        ...(finish
          ? { participant_id: next?.id ?? null, participant_name: next?.participant_name ?? null, user_id: next?.user_id ?? null, done_stage_ids: [], skipped_stage_ids: next?.session_state?.skipped_stage_ids || [] }
          : { done_stage_ids: [...(e.live_state?.done_stage_ids || []), curQ.stage_id] }),
      },
    }));
    setHostTiles(false);
    // A double tap must not press whatever button appears next.
    setDockLocked(true); window.setTimeout(() => setDockLocked(false), 700);
    toast({ title: `Scored ${n}/${marks}`, description: next ? `Calling ${next.participant_name}` : undefined });
    void flushScores().then(() => { if (readPending().length) toast({ title: "No network yet", description: "The score is kept on this phone and will be sent automatically." }); });
  };

  const skipQuestion = () => run("skip", async () => {
    if (!onStage || !answerRow) return;
    await supabase.from("general_musabaqah_answers").update({ status: "skipped" }).eq("id", answerRow.id);
    await supabase.from("general_musabaqah_participants").update({ current_question_id: null, question_timer_started_at: null, timer_remaining_seconds: null }).eq("id", onStage.id);
    await loadHost();
  });

  /** After a score: ask the next stage's question, or finish the turn when the round's stages are done. */
  const nextStep = () => run("next", async () => {
    if (!onStage) return;
    const snap = await loadHost();
    const done = stagesDoneInRound(t, curRound, stageIds, qStage, snap?.answers || answers, onStage.id, onStage.session_state?.skipped_stage_ids || []) >= round.stage_count;
    if (done) {
      await supabase.from("general_musabaqah_participants").update({ status: "waiting", current_question_id: null, question_timer_started_at: null, timer_remaining_seconds: null, session_state: { ...(onStage.session_state || {}), pick_open: false, stopped: false } }).eq("id", onStage.id);
      await log("turn_finished", `${onStage.participant_name} finished ${round.name}`, onStage.id);
      if (queue[0]) await putOnStage(queue[0]);
      else await supabase.from("general_musabaqah_events").update({ current_participant_id: null }).eq("id", eventId);
    } else {
      await supabase.from("general_musabaqah_participants").update({ current_question_id: null, question_timer_started_at: null, timer_remaining_seconds: null, session_state: { ...(onStage.session_state || {}), pick_open: true, stopped: false } }).eq("id", onStage.id);
    }
    await refreshAndPublish();
  });

  const skipStage = () => run("skipstage", async () => {
    if (!onStage || !activeStage) return;
    const skipped = Array.isArray(onStage.session_state?.skipped_stage_ids) ? onStage.session_state.skipped_stage_ids : [];
    if (skipped.includes(activeStage.id)) return;
    const nextSkipped = [...skipped, activeStage.id];
    if (onStage.current_question_id) {
      const { data: activeAnswer, error: answerReadError } = await supabase.from("general_musabaqah_answers").select("id").eq("participant_id", onStage.id).eq("question_id", onStage.current_question_id).maybeSingle();
      if (answerReadError) throw answerReadError;
      if (activeAnswer?.id) {
        const { error: answerError } = await supabase.from("general_musabaqah_answers").update({ status: "skipped" }).eq("id", activeAnswer.id);
        if (answerError) throw answerError;
      }
    }
    const { error } = await supabase.from("general_musabaqah_participants").update({
      current_question_id: null, question_timer_started_at: null, timer_remaining_seconds: null,
      session_state: { ...(onStage.session_state || {}), skipped_stage_ids: nextSkipped, pick_open: true, stopped: false },
    }).eq("id", onStage.id);
    if (error) throw error;
    await log("stage_skipped", `${onStage.participant_name} missed ${activeStage.name}`, onStage.id, { stage_id: activeStage.id, stage_name: activeStage.name });
    const complete = stagesDoneInRound(t, curRound, stageIds, qStage, answers, onStage.id, nextSkipped) >= round.stage_count;
    if (complete) {
      const { error: finishError } = await supabase.from("general_musabaqah_participants").update({
        status: "waiting", current_question_id: null, question_timer_started_at: null, timer_remaining_seconds: null,
        session_state: { ...(onStage.session_state || {}), skipped_stage_ids: nextSkipped, pick_open: false, stopped: false },
      }).eq("id", onStage.id);
      if (finishError) throw finishError;
      if (queue[0]) await putOnStage(queue[0]);
      else {
        const { error: eventError } = await supabase.from("general_musabaqah_events").update({ current_participant_id: null }).eq("id", eventId);
        if (eventError) throw eventError;
      }
      await log("turn_finished", `${onStage.participant_name} finished ${round.name} after skipping the final stage`, onStage.id);
    }
    await refreshAndPublish();
  });

  const pickMine = async (row: any, n: number) => {
    if (busy || !mine) return;
    setBusy("pickmine");
    const { error } = await supabase.rpc("gm_self_ask_question", { p_participant_id: mine.id, p_question_id: row.question_id });
    setBusy(null);
    if (error) {
      const friendly = /already asked|already been asked/i.test(error.message) ? "That number was already used — pick another."
        : /not your turn/i.test(error.message) ? "It is not your turn right now."
        : /not in progress/i.test(error.message) ? "Wait for the judge to start your turn."
        : error.message;
      toast({ title: "Could not choose that number", description: friendly, variant: "destructive" });
      setPickRows(null); loadMine();
      return;
    }
    setMyPickNo(n);
    const { data: picked } = await supabase.from("general_musabaqah_questions").select("*").eq("id", row.question_id).maybeSingle();
    setMyPickedQuestion(picked || null);
    loadMine();
  };

  /* Between rounds: leaderboard → fixtures → countdown. Everyone follows the same step. */
  const publishRoundResults = () => run("advance", async () => {
    const ids = [...advSel];
    if (!ids.length) throw new Error("Pick at least one contestant to go through.");
    const next = curRound + 1;
    const results: RoundResult[] = advanceRanked.map(p => ({ id: p.id, name: p.name, score: scoreInRound(t, p.rounds, p.total, curRound), advanced: advSel.has(p.id) }));
    await refreshAndPublish({
      fields: { ...live.fields, [String(next)]: ids }, round_results: { ...live.round_results, [String(curRound)]: results },
      interlude: { from: curRound, step: "results" },
    });
    await log("round_results", `${ids.length} contestants go through to ${t.rounds[next].name}`);
    setTab("live");
  });

  const showFixtures = () => run("fixtures", async () => { await patchLive({ interlude: { from: curRound, step: "fixtures" } }); });

  const changeQualifiers = () => run("requalify", async () => {
    const fields = { ...live.fields }; delete fields[String(curRound + 1)];
    const round_results = { ...live.round_results }; delete round_results[String(curRound)];
    await patchLive({ fields, round_results, interlude: null });
  });

  const startNextRound = () => run("startnext", async () => {
    const next = curRound + 1;
    const when = advWhen ? new Date(advWhen) : null;
    if (when && !isNaN(when.getTime()) && when.getTime() - serverNow() > 2 * 60 * 1000) {
      // Another day or later: a break with the fixtures and a countdown for everyone.
      await refreshAndPublish({ round: next, interlude: null, phase: "scheduled", scheduled_at: when.toISOString(), countdown_ends_at: null });
      const { error } = await supabase.from("general_musabaqah_events").update({ status: "paused", start_time: when.toISOString() }).eq("id", eventId);
      if (error) throw error;
      await log("round_scheduled", `${t.rounds[next].name} scheduled for ${when.toISOString()}`);
      toast({ title: `${t.rounds[next].name} scheduled` });
    } else {
      const cd = t.rounds[next].countdown_seconds || 60;
      await refreshAndPublish({ round: next, interlude: null, phase: "countdown", countdown_seconds: cd, countdown_ends_at: new Date(serverNow() + cd * 1000).toISOString() });
      await log("round_advanced", `${t.rounds[next].name} begins`);
    }
  });

  const startScheduledRound = () => run("startround", async () => {
    const cd = round.countdown_seconds || 60;
    await patchLive({
      phase: cd > 0 ? "countdown" : "turns", scheduled_at: null, countdown_seconds: cd,
      countdown_ends_at: cd > 0 ? new Date(serverNow() + cd * 1000).toISOString() : null,
    });
    const { error } = await supabase.from("general_musabaqah_events").update({ status: "in_progress" }).eq("id", eventId);
    if (error) throw error;
    await log("round_started", `${round.name} started`);
  });

  const rescheduleRound = (iso: string | null) => run("resched", async () => {
    await patchLive({ scheduled_at: iso });
    await supabase.from("general_musabaqah_events").update({ start_time: iso }).eq("id", eventId);
    toast({ title: "Date and time updated" });
  });

  const addToRound = (p: any) => run("add", async () => {
    await refreshAndPublish({ fields: { ...live.fields, [String(curRound)]: [...field, p.id] } });
  });

  const announceResults = () => run("announce", async () => {
    const snap = await loadHost();
    if (!snap) return;
    const open = snap.roster.filter(p => !["finalized", "completed", "disqualified", "no_show"].includes(p.status));
    if (open.length) {
      await supabase.from("general_musabaqah_participants").update({ status: "finalized", current_question_id: null }).in("id", open.map(p => p.id));
      await supabase.from("general_musabaqah_registrations").update({ status: "completed" }).in("id", open.map(p => p.registration_id).filter(Boolean));
    }
    const qs: Record<string, string | null> = {}; snap.questions.forEach(q => { qs[q.id] = q.stage_id; });
    const rsNow = roundScores(t, stageIds, qs, snap.answers);
    const ranking = buildFinalRanking(t, live.fields, snap.roster.filter(p => !["disqualified", "no_show"].includes(p.status)).map(p => ({ id: p.id, name: p.participant_name, total: Number(p.total_score || 0) })), rsNow);
    await refreshAndPublish({ final_ranking: ranking, interlude: null });
    const { error } = await supabase.from("general_musabaqah_events").update({ status: "revealing", reveal_index: 0, current_participant_id: null }).eq("id", eventId);
    if (error) throw error;
    await log("results_ceremony_started", "Results announcement started");
  });

  const setReveal = (idx: number) => run("reveal", async () => {
    await supabase.from("general_musabaqah_events").update({ reveal_index: idx }).eq("id", eventId);
  });

  const releaseResults = () => run("release", async () => {
    const { error } = await supabase.from("general_musabaqah_events").update({ status: "completed", results_visibility: "published", leaderboard_enabled: true }).eq("id", eventId);
    if (error) throw error;
    await log("event_finalized", "Results and leaderboard released");
    toast({ title: "Results and leaderboard released" });
  });

  const resume = () => run("resume", async () => { await supabase.from("general_musabaqah_events").update({ status: "in_progress" }).eq("id", eventId); });

  const hostBack = isQuran ? `/musabaqah/quran/${eventId}` : `/musabaqah/general/${eventId}`;
  const leaveTo = () => { if (tabView !== "live") { setTab("live"); return; } if (isHost) navigate(hostBack); else navigate(-1); };

  /* ── render guards ────────────────────────────────────────────────── */
  if (loading) return <Screen staticLive={isHost && tabView === "live" && liveVisible && !scheduled}><div className="flex flex-1 items-center justify-center"><Loader2 className="animate-spin" color={GOLD} /></div></Screen>;
  if (!event) return (
    <Screen><div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-white/70">
      <p>This competition could not be found.</p>
      <button type="button" onClick={() => navigate(-1)} className="rounded-full border border-white/25 px-4 py-2 text-xs font-bold text-white">Go back</button>
    </div></Screen>
  );

  /* ── primary action for the host ──────────────────────────────────── */
  type Dock = { label: string; hint?: string; onClick: () => void; icon: React.ReactNode; disabled?: boolean; secondary?: { label: string; onClick: () => void; danger?: boolean }[]; split?: { label: string; onClick: () => void }[] };
  let dock: Dock | null = null;
  if (isHost) {
    if (!started) {
      dock = null; // Admins can monitor the waiting room; the schedule starts it automatically.
    } else if (scheduled) {
      const left = remainingSeconds(live.scheduled_at, offsetRef.current, now);
      dock = { label: `Start ${round.name}`, hint: live.scheduled_at ? (left > 0 ? `Scheduled for ${new Date(live.scheduled_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "The scheduled time has come") : "No date set — start whenever you are ready", icon: <Play size={18} />, onClick: startScheduledRound };
    } else if (status === "paused") {
      dock = { label: "Resume competition", icon: <Play size={18} />, onClick: resume };
    } else if (status === "revealing") {
      const n = live.final_ranking?.length || 0; const idx = event.reveal_index || 0;
      dock = idx >= n - 1
        ? { label: "Release results & leaderboard", icon: <Trophy size={18} />, onClick: releaseResults }
        : { label: "Reveal next place", icon: <ChevronRight size={18} />, onClick: () => setReveal(idx + 1),
            secondary: [{ label: "Jump to top 3", onClick: () => setReveal(Math.max(idx, n - 3)) }, { label: "Release now", onClick: releaseResults }] };
    } else if (status === "completed") {
      dock = { label: "End competition", hint: "Results are out. Close the live room.", icon: <Check size={18} />, onClick: () => navigate(hostBack),
        secondary: [{ label: "Open leaderboard", onClick: () => navigate(`/student/musabaqah/general/${eventId}/leaderboard`) }] };
    } else if (inCountdown) {
      dock = { label: "Start now", hint: `${round.name} starts in ${mmss(cdLeft)}`, icon: <Play size={18} />, onClick: skipCountdown };
    } else if (!onStage) {
      if (roundComplete) {
        dock = lastRound
          ? { label: "Announce results", hint: "Everyone has finished.", icon: <Trophy size={18} />, onClick: announceResults }
          : { label: "Show round results", hint: `${advSel.size} go through to ${t.rounds[curRound + 1].name}`, icon: <Flag size={18} />, onClick: publishRoundResults, disabled: advSel.size === 0 };
      } else if (queue.length) {
        dock = { label: `Call ${queue[0].participant_name}`, hint: `${queue.length} waiting · ${round.name}`, icon: <Users size={18} />, onClick: () => callContestant(queue[0]),
          split: [
            { label: "Call someone else", onClick: () => setTab("queue") },
            { label: "Add contestant", onClick: () => navigate(`/musabaqah/${isQuran ? "quran" : "general"}/${eventId}/registrations`) },
          ] };
      } else {
        dock = { label: "Waiting for contestants", hint: "Nobody is left in this round.", icon: <Users size={18} />, onClick: () => setTab("queue"), disabled: true };
      }
    } else if (turnComplete && (!curQ || scored)) {
      dock = { label: "Finish turn", hint: `${onStage.participant_name} has finished ${round.name}`, icon: <Check size={18} />, onClick: nextStep };
    } else if (!curQ && !onStage.session_state?.pick_open) {
      dock = { label: "Start · open number tiles", hint: `Let ${onStage.participant_name} choose a question number`, icon: <Play size={18} />, onClick: openPickNumbers };
    } else if (!curQ) {
      dock = { label: "Pick randomly", hint: `${onStage.participant_name} is choosing…`, icon: <Dices size={18} />, onClick: randomQuestion, disabled: freeTiles.length === 0,
        secondary: [{ label: hostTiles ? "Hide numbers" : "Choose a number for them", onClick: () => setHostTiles(h => !h) }, { label: "Skip this stage", onClick: () => { if (window.confirm(`Skip ${activeStage?.name || "this stage"}? The student will move to the next stage.`)) skipStage(); }, danger: true }] };
    } else if (scored) {
      dock = { label: "Next", hint: "Score saved", icon: <ChevronRight size={18} />, onClick: nextStep };
    } else if (tState === "idle") {
      dock = { label: "Start timer", hint: "Read the question aloud first", icon: <Play size={18} />, onClick: startTimer,
        secondary: [{ label: "Skip question", onClick: skipQuestion, danger: true }, { label: "Skip this stage", onClick: () => { if (window.confirm(`Skip ${activeStage?.name || "this stage"}? The student will move to the next stage.`)) skipStage(); }, danger: true }] };
    } else {
      dock = { label: "Save score", hint: `${scoreDraft.score || 0} / ${marks}`, icon: <Check size={18} />, onClick: saveScore,
        secondary: [{ label: "Skip question", onClick: () => { if (window.confirm("Skip this question without a score?")) skipQuestion(); }, danger: true }, { label: "Skip this stage", onClick: () => { if (window.confirm(`Skip ${activeStage?.name || "this stage"}? The student will move to the next stage.`)) skipStage(); }, danger: true }] };
    }
  }

  const interlude = started && !scheduled && ["in_progress", "paused"].includes(status) ? live.interlude : null;
  const interludeRows = interlude ? live.round_results[String(interlude.from)] || [] : [];
  const nextRound = interlude ? t.rounds[interlude.from + 1] : null;
  if (interlude) dock = null; // the between-rounds screen has its own buttons
  const speakRequests = isHost ? Object.keys(mics).filter(id => mics[id] === "requested") : [];
  const nameOf = (userId: string) => people.find(p => p.user_id === userId)?.name || "A contestant";
  const grant = isHost || meOnStage ? "full" : myMic === "allowed" ? "mic" : "none";
  // The room stays open before the start, during breaks and through the results, so people can talk.
  const showRoom = !!event.room_code;

  const rankedStandings = standings
    .map(s => ({ ...s, shown: scoreInRound(t, s.rounds, s.total, curRound) }))
    .sort((a, b) => b.shown - a.shown);

  const myLine = (() => {
    if (!mine) return null;
    if (scheduled) {
      const when = live.scheduled_at ? new Date(live.scheduled_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "";
      return field.includes(mine.id)
        ? `You are through to the ${round.name}${when ? ` — ${when}` : ""}. Be ready.`
        : `You did not go through to the ${round.name}. Stay and watch it live as a spectator.`;
    }
    if (live.final_ranking) { const pos = live.final_ranking.findIndex(r => r.id === mine.id) + 1; return pos ? `You finished ${pos}${["th", "st", "nd", "rd"][pos % 100 > 10 && pos % 100 < 14 ? 0 : pos % 10 < 4 ? pos % 10 : 0]}` : null; }
    if (!started) return "You are registered. Stay on this page — the judge will start soon.";
    if (meOnStage) return null;
    const inRound = field.includes(mine.id);
    if (live.fields[String(curRound)] && !inRound) return `Your competition ended before ${round.name}. Thank you for taking part.`;
    if (inRound && live.done[String(curRound)]?.includes(mine.id)) return round.name + " finished — wait for the result";
    if (inRound) return `You are in ${round.name}. Wait to be called.`;
    return null;
  })();

  // When the video is on screen, the stage dots sit on top of it instead of in their own bar.
  const videoInView = tabView === "live" && showRoom && videoOn;

  /* ── render ───────────────────────────────────────────────────────── */
  return (
    <Screen staticLive={tabView === "live" && liveVisible && !scheduled}>
      {flash && (
        <div role="alert" aria-live="assertive" className="pointer-events-none fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3" style={{ background: flash === "error" ? "rgba(239,68,68,.88)" : "rgba(185,28,28,.94)" }}>
          {flash === "stop" ? <Hand size={104} color="#fff" strokeWidth={2.8} /> : <AlertTriangle size={96} color="#fff" />}
          <span className="text-4xl font-black uppercase tracking-[.18em] text-white">{flash === "stop" ? "STOP" : "MISTAKE"}</span>
        </div>
      )}
      {timeUp && (
        <div role="alert" className="pointer-events-none fixed inset-0 z-[55] flex items-center justify-center" style={{ background: "rgba(185,28,28,.45)" }}>
          <p className="rounded-2xl bg-red-700 px-8 py-5 text-4xl font-black uppercase tracking-wide text-white shadow-2xl">Time’s up</p>
        </div>
      )}
      {inCountdown && <CountdownOverlay seconds={cdLeft} title={round.name} canSkip={isHost} onSkip={skipCountdown} />}

      {/* header */}
      <header ref={headerRef} className="sticky top-0 z-30 border-b border-white/10 px-3 pb-2 pt-[max(env(safe-area-inset-top),10px)]" style={{ background: "rgba(4,17,11,.92)", backdropFilter: "blur(8px)" }}>
        <div className="mx-auto grid w-full max-w-none grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1">
          <div className="flex items-center justify-start gap-2">
            <button type="button" aria-label="Back" onClick={leaveTo} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white"><ArrowLeft size={15} /></button>
            {liveQ && <span role="timer" className={`whitespace-nowrap rounded-md px-2 py-1 text-sm font-black tabular-nums ${tState === "up" ? "bg-red-600 text-white" : "bg-white/10 text-amber-200"}`}>{tState === "up" ? "Time’s up" : mmss(tLeft)}</span>}
          </div>
          <div className="min-w-0 max-w-[48vw] text-center">
            <div className="flex items-center justify-center gap-2">
              <p className="truncate text-[14px] font-extrabold text-white">{stageName || onStage?.participant_name || (isHost ? "Waiting for contestant" : event.title)}</p>
              {isQuran && calledVerse && !meOnStage && <button type="button" aria-label={mushafOpen ? "Close Qur’an Mushaf page" : "Open Qur’an Mushaf page"} title={mushafOpen ? "Close the Mushaf" : "Follow the recitation in the Mushaf"} onClick={() => setMushafOpen(open => !open)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-300/40 bg-amber-300/10 text-amber-200"><BookOpen size={17}/></button>}
            </div>
            <p className="truncate text-[10px] text-white/45">{event.title}</p>
          </div>
          <div className="flex items-center justify-end gap-1.5">
            <span className="flex items-center gap-1 rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-wider" style={{ background: status === "in_progress" ? "#dc2626" : status === "revealing" ? GOLD : "rgba(255,255,255,.12)", color: status === "revealing" ? "#06131f" : "#fff" }}>{status === "in_progress" && <Radio size={9} />}{status === "in_progress" ? "LIVE" : status === "revealing" ? "Results" : status === "completed" ? "Finished" : status === "paused" ? (scheduled ? "Break" : "Paused") : "Not started"}</span>
            {!isHost && <span className="flex items-center gap-1 text-[11px] font-bold text-white/60"><Eye size={13} />{viewers}</span>}
            <button type="button" aria-label="Menu" onClick={() => setMenuOpen(true)} className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white">
              <Menu size={16} />
              {menuUnread + speakRequests.length > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-black text-white">{menuUnread + speakRequests.length > 9 ? "9+" : menuUnread + speakRequests.length}</span>}
            </button>
          </div>
        </div>
        {t.rounds.length > 1 && started && (
          <div className="mx-auto mt-1.5 flex max-w-3xl items-center gap-1 overflow-x-auto">
            {t.rounds.map((r, i) => {
              const doneRound = i < curRound || status === "completed" || status === "revealing";
              const cur = i === curRound && !doneRound;
              return (
                <div key={r.key} className="flex items-center gap-1">
                  <span className="whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-extrabold"
                    style={{ background: cur ? accent : doneRound ? "rgba(255,255,255,.14)" : "rgba(255,255,255,.06)", color: cur ? "#06131f" : doneRound ? "#fff" : "rgba(255,255,255,.45)" }}>
                    {doneRound && !cur ? "✓ " : ""}{r.name}
                  </span>
                  {i < t.rounds.length - 1 && <span className="text-white/20">›</span>}
                </div>
              );
            })}
          </div>
        )}
      </header>

      {speakRequests.length > 0 && !peopleOpen && (
        <div className="relative z-[46] flex shrink-0 items-center gap-2 border-b border-amber-300/30 bg-[#3a2a06] px-3 py-1.5">
          <Mic size={14} className="shrink-0 text-amber-300" />
          <p className="min-w-0 flex-1 truncate text-[11px] font-bold text-white">{nameOf(speakRequests[0])} wants to speak{speakRequests.length > 1 ? ` (+${speakRequests.length - 1})` : ""}</p>
          <button type="button" onClick={() => allowMic(speakRequests[0])} className="shrink-0 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-extrabold text-white">Allow</button>
          <button type="button" onClick={() => muteMic(speakRequests[0])} className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-white">No</button>
        </div>
      )}

      {started && liveVisible && stages.length > 0 && !videoInView && (
        <div className="relative z-20 flex h-6 shrink-0 items-center justify-center gap-1.5 border-b border-white/5 bg-[#06170f]/95 px-2" aria-label="Competition stages">
          {stages.map((stage: any, i: number) => {
            const current = !stageProgress[i] && stageParticipantId && stage.id === stages.find((s: any, n: number) => !stageProgress[n])?.id;
            return <span key={stage.id} title={stage.name || `Stage ${i + 1}`} aria-label={`${stage.name || `Stage ${i + 1}`}: ${stageProgress[i] ? "completed" : current ? "current" : "upcoming"}`} className={`h-2 w-2 rounded-full border ${stageProgress[i] ? "border-emerald-300 bg-emerald-400" : current ? "border-amber-200 bg-amber-200/50" : "border-white/35 bg-transparent"}`} />;
          })}
          <span className="ml-1 text-[8px] font-semibold text-white/45">{stages.length} stages</span>
        </div>
      )}

        {mushafOpen && displayedVerse && !meOnStage && createPortal(
          <div className="fixed inset-x-0 bottom-0 z-[100] flex flex-col bg-[#efe3c6]" style={{ top: Math.max(0, headerRef.current?.getBoundingClientRect().bottom ?? 0) }} role="dialog" aria-label="Live Qur’an Mushaf">
            <div ref={mushafBox} className="flex min-h-0 flex-1 justify-center overflow-hidden">
              {mushafPage ? <div className="relative h-full w-full min-w-0"><PrintedMushafPage page={mushafPage} highlight={displayedVerse} height={mushafH} frame fillWidth /></div> : <p className="self-center text-sm text-[#5b4932]">Loading the Madinah Mushaf page…</p>}
            </div>
          </div>
        , document.body)}

      <main className={`mx-auto flex w-full min-h-0 flex-1 flex-col px-1 ${tabView === "live" && liveVisible && !scheduled ? "overflow-hidden" : "overflow-y-auto pt-2 pb-4"}`}>
        {myLine && tabView === "live" && !liveVisible && (
          <p className="mb-3 rounded-xl border px-3 py-2 text-center text-[12px] font-bold" style={{ borderColor: meOnStage ? GOLD : "rgba(255,255,255,.12)", background: meOnStage ? GOLD + "1f" : "rgba(255,255,255,.05)", color: meOnStage ? GOLD : "rgba(255,255,255,.8)" }}>{myLine}</p>
        )}

        {tabView === "live" && (
          <>
                {showRoom && (
                  <div className="-mx-1 mb-1 flex shrink-0 flex-col touch-none overscroll-none">
                    {videoOn ? (
                      // Fixed height: the bottom edge sits at mid-screen and long questions scroll underneath.
                      <div className={`relative min-h-[220px] w-full shrink-0 overflow-hidden bg-black ${!liveVisible || scheduled ? "h-[30dvh]" : ["revealing", "completed"].includes(status) ? "h-[34dvh]" : isHost ? "h-[calc(58.5dvh-3.5rem)]" : "h-[calc(50dvh-3.5rem)]"}`}>
                        <div className="absolute inset-0"><LiveVideo roomCode={event.room_code} grant={grant} onStageUserId={ls.user_id} micWaiting={myMic === "requested"} onAskMic={askMic} /></div>
                        {liveVisible && stages.length > 0 && (
                          <div className="pointer-events-none absolute left-1/2 top-2 z-[40] flex h-8 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full px-3 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" aria-label="Competition stages">
                            {stages.map((stage: any, i: number) => {
                              const current = !stageProgress[i] && stageParticipantId && stage.id === stages.find((s: any, n: number) => !stageProgress[n])?.id;
                              return <span key={stage.id} title={stage.name || `Stage ${i + 1}`} aria-label={`${stage.name || `Stage ${i + 1}`}: ${stageProgress[i] ? "completed" : current ? "current" : "upcoming"}`} className={`h-2 w-2 rounded-full border ${stageProgress[i] ? "border-emerald-300 bg-emerald-400" : current ? "border-amber-200 bg-amber-200/50" : "border-white/35 bg-transparent"}`} />;
                            })}
                            <span className="ml-1 text-[8px] font-semibold text-white/45">{stages.length} stages</span>
                          </div>
                        )}
                        
                        {roomNotice && <div className="pointer-events-none absolute left-3 right-3 top-10 z-30 mx-auto max-w-sm rounded-xl border border-white/15 bg-black/80 px-3 py-2 shadow-lg backdrop-blur"><p className="text-[9px] font-bold text-amber-200">{roomNotice.sender_name}</p><p className="truncate text-xs font-semibold text-white">{roomNotice.body}</p></div>}
                      </div>
                    ) : (
                      <button type="button" onClick={() => setVideoOn(true)} className="mx-2 flex w-[calc(100%-1rem)] items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-white/80"><Video size={15} /> Show video</button>
                    )}
                  </div>
                )}

            {/* not started */}
            {!started && (
              <Panel>
                <Flag size={30} color={GOLD} className="mx-auto" />
                <p className="mt-3 text-center text-lg font-extrabold text-white">The competition has not started</p>
                {event.start_time && <p className="mt-1 text-center text-sm text-white/55">Planned for {new Date(event.start_time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p>}
                {event.start_time ? (
                  <div className="mt-4 grid grid-cols-4 gap-2" role="timer" aria-label="Competition countdown">
                    {[
                      { label: "Days", value: Math.floor(scheduledStartLeft / 86400) },
                      { label: "Hours", value: Math.floor((scheduledStartLeft % 86400) / 3600) },
                      { label: "Minutes", value: Math.floor((scheduledStartLeft % 3600) / 60) },
                      { label: "Seconds", value: scheduledStartLeft % 60 },
                    ].map((part) => <div key={part.label} className="rounded-xl border border-white/10 bg-white/[.05] px-1 py-2 text-center">
                      <span className="block text-xl font-black tabular-nums text-amber-200">{String(part.value).padStart(2, "0")}</span>
                      <span className="text-[9px] font-bold uppercase tracking-wide text-white/45">{part.label}</span>
                    </div>)}
                  </div>
                ) : <p className="mt-3 text-center text-sm text-amber-100/70">The competition start time has not been set.</p>}
                <p className="mt-3 text-center text-xs text-white/45">{isHost ? "You can monitor the room here. The competition will start automatically when the countdown reaches zero." : "Stay on this page. The competition will start automatically when the countdown reaches zero."}</p>
              </Panel>
            )}

            {/* results */}
            {(status === "revealing" || status === "completed") && !isHost && mine && (
              <p className="mb-2 text-center text-xs text-white/55">Want to say something? Tap the microphone and wait to be allowed.</p>
            )}
            {(status === "revealing" || status === "completed") && (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3" style={{ scrollbarWidth: "thin" }}>
                {status === "revealing" && <Panel><Ceremony ranking={live.final_ranking || []} revealIndex={event.reveal_index || 0} isQuran={isQuran} /></Panel>}
                {status === "completed" && (
                  <Panel>
                    <Trophy size={24} color={GOLD} className="mx-auto" />
                    <p className="mt-1 text-center text-sm font-extrabold text-white">Results are out</p>
                    <div className="mt-2">
                      <StandingsList carry rows={(live.final_ranking || []).map(r => ({ id: r.id, name: r.name, total: r.score, rounds: [], shown: r.score }))} meId={mine?.id} roundNames={[]} />
                    </div>
                    <button type="button" onClick={() => navigate(`/student/musabaqah/general/${eventId}/leaderboard`)} className="mx-auto mt-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold text-[#06131f]" style={{ background: GOLD }}>
                      <Medal size={13} /> Open the full leaderboard
                    </button>
                  </Panel>
                )}
              </div>
            )}

            {/* break between rounds */}
            {started && scheduled && (live.round_results[String(curRound - 1)] || []).length > 0 && (
              <Panel><CupFixtures roundName={round.name} isQuran={isQuran} meId={mine?.id} qualifiers={live.round_results[String(curRound - 1)].filter(r => r.advanced)} /></Panel>
            )}
            {started && scheduled && (
              <BreakScreen roundName={round.name} prevRoundName={t.rounds[Math.max(0, curRound - 1)].name} scheduledAt={live.scheduled_at}
                offsetMs={offsetRef.current} now={now} results={live.round_results[String(curRound - 1)]} meId={mine?.id} isHost={isHost} onReschedule={rescheduleRound} />
            )}

            {/* live */}
            {started && !scheduled && ["in_progress", "paused"].includes(status) && (
              <>
                {!isHost && (
                  <div className="relative z-40 h-0">
                    <button type="button" aria-label="Chat" onClick={() => setChatOpen(true)} className="absolute -top-10 left-2 flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-[#12291d] text-white shadow-lg shadow-black/60">
                      <MessageCircle size={16} />
                      {unread > 0 && <span className="absolute -right-1 -top-1 min-w-[16px] rounded-full bg-red-600 px-1 text-[9px] font-black leading-4">{unread > 9 ? "9+" : unread}</span>}
                    </button>
                  </div>
                )}

                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pt-1">
                {status === "paused" && <p className="mb-3 rounded-xl bg-amber-500/15 px-3 py-2 text-center text-xs font-bold text-amber-300">The competition is paused</p>}

                {/* Compact judge mistake controls stay between the video and question. */}
                {isHost && isQuran && onStage && curQ && !scored && (
                  <div className="mb-2 flex items-center gap-1 rounded-xl border px-1.5 py-1" style={{ borderColor: GOLD + "44", background: "rgba(4,17,11,.96)" }}>
                    <span className="shrink-0 text-[8px] font-extrabold uppercase tracking-wide text-white/45">Mistakes</span>
                    <button type="button" onClick={flagMistake} className="min-h-8 flex-1 rounded-lg border border-red-400/30 bg-red-500/15 px-1 text-[10px] font-extrabold text-red-200">Major · {major}</button>
                    <button type="button" onClick={() => changeMinor(1)} className="min-h-8 flex-1 rounded-lg border border-amber-300/30 bg-amber-400/10 px-1 text-[10px] font-extrabold text-amber-100">Minor · {minor}</button>
                    {tState === "running" && <button type="button" onClick={stopTimer} className="flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2 text-[10px] font-bold text-white"><Square size={10} />Stop</button>}
                    {minor > 0 && <button type="button" aria-label="Undo minor mistake" onClick={() => changeMinor(-1)} className="h-8 w-7 rounded-lg bg-white/10 text-xs font-black text-white">−</button>}
                  </div>
                )}

                {/* on stage */}
                {stageName ? (
                  <div className={`flex w-full min-w-0 flex-col ${isHost || (videoOn && liveQ) ? "shrink-0" : "flex-1"}`}>
                    {shownQuestion ? (
                      <div className="mt-1 flex min-w-0 flex-1 flex-col gap-1">
                        {isHost && onStage && curQ && !scored && (
                          <div role="tablist" className="flex gap-1 rounded-xl border border-white/10 bg-black/20 p-1">
                            {([[false, "Question"], [true, `Marks · ${scoreDraft.score || 0}/${marks}`]] as const).map(([grade, label]) => (
                              <button key={String(grade)} type="button" role="tab" aria-selected={showGrade === grade} onClick={() => setShowGrade(grade)}
                                className="h-8 flex-1 rounded-lg text-[12px] font-extrabold" style={{ background: showGrade === grade ? GOLD : "transparent", color: showGrade === grade ? "#06131f" : "rgba(255,255,255,.65)" }}>{label}</button>
                            ))}
                          </div>
                        )}
                        {!(isHost && curQ && !scored && showGrade) && (
                          isVerseQ && (verse?.id !== shownQuestion.id || !verse.text)
                            ? <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-5 text-center text-xs text-white/65" dir="rtl">جارٍ تحميل الآية كاملة…</div>
                            : <QuestionCard q={isVerseQ ? { ...shownQuestion, question_text: "", question_text_ar: "", options: [] } : shownQuestion}
                                intro={isVerseQ ? `${femaleContestant ? "اقرئي" : "اقرأ"} من قوله تعالى:` : undefined}
                                verse={isVerseQ ? verse?.text : undefined}
                                large fill={!isHost && !videoOn} number={isHost ? qNumber : meOnStage ? myPickNo : null} stageName={null} />
                        )}
                        {(major > 0 || minorShown > 0) && <p className="text-center text-xs font-bold text-red-300">{[major > 0 && `${major} major`, minorShown > 0 && `${minorShown} minor`].filter(Boolean).join(" · ")} mistake{major + minorShown === 1 ? "" : "s"}</p>}
                        {liveMarked && <p className="text-center text-sm font-bold" style={{ color: GOLD }}>Answer marked</p>}
                      </div>
                    ) : (
                      <p className="mt-3 text-center text-xs text-white/60">{meOnStage ? (mine?.current_question_id ? "Number selected. Waiting for the admin to start the question." : "Choose a number below.") : isHost ? (onStage?.current_question_id ? "Number selected. Press Start to reveal the question and begin the countdown." : `Waiting for ${stageName} to choose a number…`) : `${stageName} is choosing a question…`}</p>
                    )}
                  </div>
                ) : (
                  !roundComplete && (
                    <Panel>
                      <Users size={28} color={GOLD} className="mx-auto" />
                      <p className="mt-3 text-center text-base font-extrabold text-white">{inCountdown ? `${round.name} is about to start` : "Waiting for the next contestant"}</p>
                      <p className="mt-1 text-center text-xs text-white/50">
                        {(live.done[String(curRound)]?.length || 0)} of {field.length} finished in {round.name}
                      </p>
                    </Panel>
                  )
                )}

                {/* contestant: choose your own number */}
                {meOnStage && !liveQ && !mine?.current_question_id && mine?.session_state?.pick_open && status === "in_progress" && !inCountdown && (
                  <Panel>
                    <p className="mb-1 text-center text-sm font-extrabold text-white">Choose a number</p>
                    <p className="mb-2 text-center text-[10px] text-white/50">Tap a number to begin.</p>
                    {!pickRows ? (
                      <div className="flex justify-center py-6"><Loader2 className="animate-spin" color={GOLD} /></div>
                    ) : myTiles.length === 0 ? (
                      <p className="py-4 text-center text-sm text-white/55">No question numbers left — tell the judge.</p>
                    ) : (
                      <div className="grid grid-cols-4 gap-3 sm:grid-cols-5">
                        {myTiles.map((r: any, i: number) => {
                          const used = r.already_asked || (ls.used_question_ids || []).includes(r.question_id);
                          return (
                            <button key={r.question_id} type="button" disabled={used || !!busy} onClick={() => pickMine(r, i + 1)}
                              className="aspect-square rounded-xl text-lg font-black active:scale-95"
                              style={{ background: used ? "rgba(255,255,255,.05)" : accent, color: used ? "rgba(255,255,255,.25)" : "#06131f", textDecoration: used ? "line-through" : "none" }}>{i + 1}</button>
                          );
                        })}
                      </div>
                    )}
                  </Panel>
                )}

                {/* host: question tiles (only to choose for the contestant) */}
                {isHost && onStage && !curQ && !turnComplete && onStage.session_state?.pick_open && hostTiles && (
                  <Panel>
                    <p className="mb-3 text-xs font-extrabold uppercase tracking-wide text-white/60">Pick a question · {activeStage?.name}</p>
                    <div className="grid grid-cols-5 gap-2">
                      {tiles.map((q, i) => {
                        const used = usedSet.has(q.id);
                        return (
                          <button key={q.id} type="button" disabled={used || !!busy} onClick={() => pickQuestion(q)}
                            className="aspect-square rounded-xl text-lg font-black"
                            style={{ background: used ? "rgba(255,255,255,.05)" : accent, color: used ? "rgba(255,255,255,.25)" : "#06131f", textDecoration: used ? "line-through" : "none" }}>{i + 1}</button>
                        );
                      })}
                    </div>
                  </Panel>
                )}

                {/* host: scoring */}
                {isHost && onStage && curQ && !scored && showGrade && (
                  <Panel>
                    <div className="mb-3 flex items-center gap-2">
                      <input type="number" inputMode="decimal" min={0} max={marks} value={scoreDraft.score} onChange={e => setScoreDraft(d => ({ ...d, score: e.target.value }))}
                        className="w-24 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-center text-2xl font-black text-white outline-none" />
                      <span className="text-sm font-bold text-white/55">/ {marks}</span>
                      <div className="ml-auto flex gap-1.5">
                        {([["Full", 1, "correct"], ["¾", 0.75, "partially_correct"], ["¼", 0.25, "partially_incorrect"], ["0", 0, "incorrect"]] as const).map(([l, f, c]) => (
                          <button key={l} type="button" onClick={() => setScoreDraft({ score: String(Math.round(marks * f)), correctness: c })}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-extrabold" style={{ background: scoreDraft.correctness === c ? GOLD : "rgba(255,255,255,.1)", color: scoreDraft.correctness === c ? "#06131f" : "#fff" }}>{l}</button>
                        ))}
                      </div>
                    </div>
                    {curQ.expected_answer && (
                      <div>
                        <button type="button" onClick={() => setShowAnswer(s => !s)} className="text-[11px] font-bold" style={{ color: GOLD }}>{showAnswer ? "Hide" : "Show"} expected answer</button>
                        {showAnswer && <p dir="auto" className="mt-2 whitespace-pre-wrap rounded-xl bg-white/[.06] p-3 text-sm text-white/90">{curQ.expected_answer}</p>}
                      </div>
                    )}
                  </Panel>
                )}

                {/* host: round finished → who goes through */}
                {roundComplete && !live.interlude && (
                  <Panel>
                    <Flag size={26} color={GOLD} className="mx-auto" />
                    <p className="mt-2 text-center text-lg font-extrabold text-white">{round.name} is finished</p>
                    {lastRound ? (
                      <p className="mt-1 text-center text-xs text-white/55">Everyone has answered. Announce the results when you are ready.</p>
                    ) : (
                      <>
                        <p className="mt-1 text-center text-xs text-white/55">Top {round.advance} go through to {t.rounds[curRound + 1].name}. Tap to change.</p>
                        {advSuggestion.tie > 0 && <p className="mt-2 rounded-lg bg-amber-500/15 px-3 py-1.5 text-center text-[11px] font-bold text-amber-300">Tie at the cut-off — {advSuggestion.tie} extra selected. Untick anyone you want to leave out.</p>}
                        <ul className="mt-3 grid gap-1.5">
                          {advanceRanked.map((p, i) => {
                            const on = advSel.has(p.id);
                            return (
                              <li key={p.id}>
                                <button type="button" onClick={() => setAdvSel(s => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })}
                                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left" style={{ background: on ? accent + "26" : "rgba(255,255,255,.05)", border: `1px solid ${on ? accent : "transparent"}` }}>
                                  <span className="w-5 text-center text-xs font-black text-white/50">{i + 1}</span>
                                  <span className="flex-1 truncate text-[14px] font-bold text-white">{p.name}</span>
                                  <span className="font-black tabular-nums" style={{ color: GOLD }}>{scoreInRound(t, p.rounds, p.total, curRound)}</span>
                                  <span className="flex h-5 w-5 items-center justify-center rounded-full" style={{ background: on ? accent : "rgba(255,255,255,.12)", color: "#06131f" }}>{on && <Check size={12} />}</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                  </Panel>
                )}
                </div>
              </>
            )}
          </>
        )}

        {tabView === "road" && <Panel><RoadToFinal t={t} live={{ ...live, standings: standings }} accent={accent} meId={mine?.id} /></Panel>}

        {tabView === "table" && (
          <Panel>
            <StandingsList rows={rankedStandings} meId={mine?.id} roundNames={t.rounds.map(r => r.name)} carry={t.carry_scores} />
          </Panel>
        )}

        {tabView === "queue" && isHost && (
          <Panel>
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold uppercase tracking-wide text-white/60">Contestants &amp; Call Order · {round.name}</p>
              <button type="button" onClick={() => setPeopleOpen(true)} className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[10px] font-bold text-white"><Mic size={13} /> Mics{ speakRequests.length > 0 ? " · " + speakRequests.length : ""}</button>
            </div>
            {roster.length === 0 ? <p className="py-6 text-center text-sm text-white/50">Nobody has been admitted yet.</p> : (
              <ul className="grid gap-1.5">
                {roster.map(p => {
                  const inField = field.includes(p.id);
                  const done = inField && doneIn(p.id);
                  const here = p.id === event.current_participant_id;
                  return (
                    <li key={p.id} className="flex items-center gap-2 rounded-xl bg-white/[.05] px-3 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-bold text-white">{p.participant_name}</span>
                        <span className="block text-[10px] text-white/45">{here ? "On stage" : !started ? "Admitted" : !inField ? (curRound === 0 ? "Not in this round" : "Out") : done ? "Finished" : "Waiting"} · {Number(p.total_score || 0)} pts</span>
                      </span>
                      {started && inField && !done && !here && status === "in_progress" && (
                        <button type="button" disabled={!!busy} onClick={() => callContestant(p)} className="rounded-full px-3 py-1.5 text-xs font-extrabold text-[#06131f]" style={{ background: accent }}>Call</button>
                      )}
                      {started && !inField && curRound === 0 && status === "in_progress" && (
                        <button type="button" disabled={!!busy} onClick={() => addToRound(p)} className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white"><UserPlus size={12} /> Add</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {started && status === "in_progress" && (
              <button type="button" onClick={() => { if (window.confirm("End the competition now and announce the results?")) announceResults(); }}
                className="mt-4 w-full rounded-xl border border-red-400/40 py-2.5 text-xs font-bold text-red-300">End now & announce results</button>
            )}
          </Panel>
        )}
      </main>

      {/* between rounds: leaderboard, then fixtures */}
      {interlude && nextRound && tabView === "live" && (
        <div className="fixed inset-x-0 bottom-0 z-[45] flex flex-col" style={{ top: headerRef.current?.getBoundingClientRect().bottom || 56, background: "radial-gradient(circle at 50% 35%, #12402a 0%, #04110b 75%)" }}>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
            {interlude.step === "results"
              ? <RoundLeaderboard roundName={t.rounds[interlude.from].name} rows={interludeRows} meId={mine?.id} />
              : <CupFixtures roundName={nextRound.name} isQuran={isQuran} meId={mine?.id} qualifiers={interludeRows.filter(r => r.advanced)} />}
            {!isHost && mine && interludeRows.some(r => r.id === mine.id) && (
              <p className="mt-4 text-center text-sm font-bold" style={{ color: GOLD }}>{interludeRows.find(r => r.id === mine.id)?.advanced ? `You are through to the ${nextRound.name}. Be ready.` : "Thank you for taking part. Stay and watch."}</p>
            )}
          </div>
          <div className="shrink-0 border-t border-white/10 px-3 pb-[max(env(safe-area-inset-bottom),8px)] pt-2">
            {!isHost ? (
              <p className="py-1 text-center text-[11px] font-bold text-white/55">Waiting for the judge…</p>
            ) : (
              <>
                {interlude.step === "fixtures" && (
                  <label className="mb-2 block text-[10px] font-bold text-white/60">Date of {nextRound.name} (leave empty to count down now)
                    <input type="datetime-local" value={advWhen} onChange={e => setAdvWhen(e.target.value)} className="mt-1 w-full rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white outline-none" />
                  </label>
                )}
                <div className="flex gap-2">
                  <button type="button" disabled={!!busy} onClick={interlude.step === "results" ? changeQualifiers : () => run("back", async () => { await patchLive({ interlude: { from: curRound, step: "results" } }); })} className={`${TILE} flex-1 border border-white/20 bg-white/10 text-white`}>{interlude.step === "results" ? "Change who goes through" : "Back"}</button>
                  <button type="button" disabled={!!busy} onClick={interlude.step === "results" ? showFixtures : startNextRound} className={`${TILE} flex-[1.6] text-[#06131f]`} style={{ background: GOLD }}>
                    {busy ? <Loader2 size={16} className="animate-spin" /> : <ChevronRight size={16} />}
                    {interlude.step === "results" ? "Next" : advWhen ? `Schedule ${nextRound.name}` : "Next · start countdown"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {peopleOpen && (
        <MicList people={people} mics={mics} online={online} meId={user?.id} isHost={isHost} onAsk={askMic} onAllow={allowMic} onMute={muteMic} onMuteAll={() => muteMic()} onClose={() => setPeopleOpen(false)} />
      )}

      {/* hamburger menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-[60]" onClick={() => setMenuOpen(false)}>
          <div className="absolute right-3 top-[calc(max(env(safe-area-inset-top),10px)+50px)] w-[min(92vw,360px)] rounded-2xl border border-white/15 p-2 shadow-2xl shadow-black/60" style={{ background: "rgba(6,24,16,.98)" }} onClick={e => e.stopPropagation()}>
            <div className="grid grid-cols-2 gap-1.5">
            {([
              { key: "live", label: "Live", icon: <Radio size={17} />, onClick: () => setTab("live") },
              ...(isHost ? [{ key: "queue", label: "Contestants & Call Order", icon: <Users size={17} />, onClick: () => setTab("queue") }] : []),
              // During the competition students stay on the live screen.
              ...(isHost || status !== "in_progress" ? [
                { key: "table", label: "Scores", icon: <Trophy size={17} />, onClick: () => setTab("table") },
                ...(t.rounds.length > 1 ? [{ key: "road", label: "Road to final", icon: <Flag size={17} />, onClick: () => setTab("road") }] : []),
              ] : []),
              ...(isHost ? [{ key: "settings", label: "Marks and timer", icon: <ListOrdered size={17} />, onClick: openSettings }] : []),
              ...(!chatOutside ? [{ key: "chat", label: "Chat", icon: <MessageCircle size={17} />, onClick: () => setChatOpen(true), badge: unread }] : []),
            ] as { key: string; label: string; icon: React.ReactNode; onClick: () => void; badge?: number }[]).map(x => (
              <button key={x.key} type="button" onClick={() => { x.onClick(); setMenuOpen(false); }}
                className="relative flex min-w-0 items-center justify-center gap-2 rounded-xl border border-white/10 px-2 py-3 text-center text-[11px] font-bold"
                style={{ background: tabView === x.key ? accent + "26" : "rgba(255,255,255,.04)", color: tabView === x.key ? accent : "#fff" }}>
                {x.icon}<span>{x.label}</span>
                {!!x.badge && <span className="absolute right-1 top-1 min-w-[16px] rounded-full bg-red-600 px-1 text-[9px] font-black leading-4 text-white">{x.badge > 99 ? "99+" : x.badge}</span>}
              </button>
            ))}
            </div>
          </div>
        </div>
      )}

      {/* marks and timer */}
      {isHost && settings && (
        <div className="fixed inset-0 z-[75] flex flex-col justify-end bg-black/60" onClick={() => setSettings(null)}>
          <form onSubmit={e => { e.preventDefault(); saveSettings(); }} onClick={e => e.stopPropagation()}
            className="max-h-[80dvh] overflow-y-auto rounded-t-2xl border-t border-white/15 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3" style={{ background: "#071a11" }}>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-extrabold text-white">Marks and timer</p>
              <button type="button" aria-label="Close" onClick={() => setSettings(null)} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white"><X size={16} /></button>
            </div>
            {stages.map((s: any, i: number) => (
              <fieldset key={s.id} className="mb-2 rounded-xl border border-white/10 p-3">
                <p className="mb-2 truncate text-[13px] font-extrabold text-white">{s.name || `Stage ${i + 1}`}</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] font-bold text-white/60">Marks
                    <input type="number" inputMode="decimal" min={1} placeholder="mixed" value={settings.marks[s.id] ?? ""} onChange={e => setSettings({ ...settings, marks: { ...settings.marks, [s.id]: e.target.value } })}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-white outline-none" />
                  </label>
                  <label className="text-[11px] font-bold text-white/60">Timer (seconds)
                    <input type="number" inputMode="numeric" min={5} value={settings.seconds[s.id] ?? ""} onChange={e => setSettings({ ...settings, seconds: { ...settings.seconds, [s.id]: e.target.value } })}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-white outline-none" />
                  </label>
                </div>
              </fieldset>
            ))}
            <button type="submit" disabled={savingSettings} className="mt-2 h-10 w-full rounded-lg text-[13px] font-extrabold text-[#06131f] disabled:opacity-40" style={{ background: GOLD }}>{savingSettings ? "Saving…" : "Save"}</button>
          </form>
        </div>
      )}

      {/* host chat */}
      {chatOpen && (
        <div className="fixed inset-0 z-[70] flex flex-col justify-end bg-black/50" onClick={() => setChatOpen(false)}>
          <div className="flex h-[78dvh] w-full flex-col rounded-t-2xl border-t border-white/15" style={{ background: "#071a11" }} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <p className="text-sm font-extrabold text-white">Chat</p>
              <button type="button" aria-label="Close chat" onClick={() => setChatOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white"><X size={16} /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-3">
              {chatMsgs.length === 0 && <p className="py-10 text-center text-xs text-white/45">No messages yet.</p>}
              <ul className="grid gap-2">
                {chatMsgs.map(m => {
                  const mine = m.user_id === user?.id;
                  return (
                    <li key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                      {!mine && <span className="mb-0.5 px-1 text-[10px] font-bold text-white/50">{m.sender_name}{isHost && m.audience === "room" ? " · Room" : ""}</span>}
                      <span dir="auto" className="max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-[13px]" style={{ background: mine ? GOLD : "rgba(255,255,255,.09)", color: mine ? "#06131f" : "#fff" }}>{m.body}</span>
                      <span className="mt-0.5 px-1 text-[9px] text-white/35">{new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    </li>
                  );
                })}
              </ul>
              <div ref={chatEndRef} />
            </div>
            <form onSubmit={e => { e.preventDefault(); sendChat(); }} className="flex items-center gap-2 border-t border-white/10 px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-3">
              {isHost && <button type="button" onClick={() => setToRoom(v => !v)} className="shrink-0 rounded-full bg-white/10 px-2.5 py-2 text-[10px] font-bold text-white">To: {toRoom ? "Room" : "Judges"}</button>}
              <input value={chatText} onChange={e => setChatText(e.target.value)} maxLength={1000} placeholder="Type a message" dir="auto"
                className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/10 px-4 py-2.5 text-sm text-white outline-none placeholder:text-white/35" />
              <button type="submit" aria-label="Send" disabled={!chatText.trim()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#06131f] disabled:opacity-40" style={{ background: GOLD }}><Send size={17} /></button>
            </form>
          </div>
        </div>
      )}

      {/* host dock: one row, the same height as the header */}
      {isHost && dock && (
        <div className="sticky bottom-0 z-30 shrink-0 border-t border-white/10 px-2 pb-[max(env(safe-area-inset-bottom),7px)] pt-[7px]" style={{ background: "rgba(4,17,11,.96)" }}>
          <div className="flex w-full items-stretch gap-1.5">
            <button type="button" disabled={dock.disabled || !!busy || dockLocked} onClick={dock.onClick}
              className={`${TILE} flex-[1.6] text-[#06131f]`} style={{ background: GOLD }}>
              {busy ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <span className="shrink-0">{dock.icon}</span>}
              <span className="min-w-0">
                <span className={`block text-[11px] ${dock.hint ? "truncate" : "line-clamp-2"}`}>{dock.label}</span>
                {dock.hint && <span className="block truncate text-[9px] font-bold opacity-70">{dock.hint}</span>}
              </span>
            </button>
            {dock.split?.map(b => (
              <button key={b.label} type="button" disabled={!!busy || dockLocked} onClick={b.onClick} className={`${TILE} flex-1 border border-white/20 bg-white/10 text-white`}>
                <span className="line-clamp-2">{b.label}</span>
              </button>
            ))}
            {dock.secondary?.map(x => (
              <button key={x.label} type="button" disabled={!!busy || dockLocked} onClick={x.onClick} className={`${TILE} flex-1 border border-white/20 bg-white/10`} style={{ color: x.danger ? "#fca5a5" : "#fff" }}>
                <span className="line-clamp-2">{x.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Screen>
  );
}

const TILE = "flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl px-1.5 text-center text-[10px] font-extrabold leading-tight disabled:opacity-40";

type PendingScore = {
  p_participant_id: string; p_question_id: string; p_score: number; p_correctness: string; p_comment: string | null;
  p_judge_name: string; p_finish_turn: boolean; p_next_participant_id: string | null;
};

/** Keeps a score that is still being sent from looking unsaved after a reload. */
function withPending(rows: any[], pending: PendingScore[]) {
  if (!pending.length) return rows;
  return rows.map(a => {
    const p = pending.find(x => x.p_participant_id === a.participant_id && x.p_question_id === a.question_id);
    return p ? { ...a, status: "marked", general_musabaqah_scores: [{ score: p.p_score }] } : a;
  });
}

function mergeRows(prev: any[], next: any[]) {
  const old = new Map(prev.map(r => [r.id, r]));
  return next.map(r => ({ ...old.get(r.id), ...r }));
}

function Screen({ children, staticLive = false }: { children: React.ReactNode; staticLive?: boolean }) {
  return <div className={`flex ${staticLive ? "fixed inset-0 overflow-hidden overscroll-none" : "min-h-[100dvh]"} flex-col text-white`} style={{ background: "linear-gradient(180deg,#0a2417 0%,#04110b 55%)" }}>{children}</div>;
}
function Panel({ children }: { children: React.ReactNode }) {
  return <section className="mb-3 rounded-2xl border border-white/10 p-4" style={{ background: "rgba(255,255,255,.04)" }}>{children}</section>;
}
