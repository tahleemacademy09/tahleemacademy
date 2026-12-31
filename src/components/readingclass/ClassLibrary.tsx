import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, BookOpen, CalendarDays, ChevronDown, MessageCircle, Lock, FileText, Loader2, Video, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import ClassCountdown, { useNow } from "./ClassCountdown";
import RoomChat from "./RoomChat";
import ReadingPushButton from "./ReadingPushButton";
import { fmtLagos } from "@/lib/readingClass";

type Item = { id: string; title: string; note?: string | null; url?: string | null };
type Session = { id: string; session_number: number; title: string; title_ar: string | null; topic: string | null; topic_ar: string | null; starts_at: string; duration_minutes: number };
type Library = Record<"syllabus" | "materials" | "recordings", Item[]>;
type Tab = "syllabus" | "lessons" | "materials" | "recordings" | "chat";

// Card colours match the subject pages: [text, background, border]
const HUES = [["#1d4ed8", "#eff6ff", "#bfdbfe"], ["#15803d", "#f0fdf4", "#bbf7d0"], ["#7c3aed", "#faf5ff", "#e9d5ff"], ["#c2410c", "#fff7ed", "#fed7aa"], ["#be123c", "#fff1f2", "#fecdd3"], ["#065f46", "#ecfdf5", "#a7f3d0"]];
const SERIF = "'Playfair Display',Georgia,serif";

export default function ClassLibrary({ cohortId, code, title, titleAr, sessions, states, lang = "en", onJoin, joining, joinMsg = "", teacherHere, onBack, onSettings, footer, startMs }: {
  cohortId: string; code: string; title: string; titleAr?: string | null; sessions: Session[]; states: string[]; lang?: string;
  onJoin: () => void; joining: boolean; joinMsg?: string; teacherHere?: boolean; onBack?: () => void; onSettings?: () => void; footer?: ReactNode; startMs?: number | null;
}) {
  const ar = lang === "ar";
  const now = useNow();
  const waiting = !!startMs && startMs > now;
  const staffView = !!onSettings;
  const locked = waiting && !staffView; // students see only the chat until the countdown ends
  const [lib, setLib] = useState<Library>({ syllabus: [], materials: [], recordings: [] });
  const [error, setError] = useState("");
  const [params] = useSearchParams();
  const openChat = params.get("open") === "chat"; // notification deep link
  const [tab, setTab] = useState<Tab>(locked || openChat ? "chat" : "syllabus");
  useEffect(() => { if (openChat) setTab("chat"); }, [openChat]);
  const view: Tab = tab;
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  // Fill exactly the space below the site's top bar, whatever its height.
  const root = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(72);
  useLayoutEffect(() => {
    const el = root.current;
    if (el) setTop(Math.max(0, el.getBoundingClientRect().top + window.scrollY));
  }, []);
  useEffect(() => {
    if (locked) return;
    void (supabase as any).rpc("get_reading_class_library", { p_cohort_id: cohortId, p_code: code })
      .then(({ data, error }: any) => (error ? setError(error.message) : data && setLib(data)));
  }, [cohortId, code, locked]);

  const href = (u: string) => (u.startsWith("http") ? u : supabase.storage.from("subject-materials").getPublicUrl(u).data.publicUrl);
  const done = states.filter((s) => s === "done").length;
  const tabs: [Tab, string, typeof BookOpen][] = [
    ["syllabus", ar ? "المنهج" : "Syllabus", CalendarDays], ["lessons", ar ? "الدروس" : "Lessons", BookOpen],
    ["materials", ar ? "المواد" : "Materials", FileText], ["recordings", ar ? "التسجيلات" : "Recordings", Video], ["chat", ar ? "المحادثة" : "Chat", MessageCircle],
  ];

  // Admin-written syllabus wins; otherwise the class sessions are the syllabus.
  const cards = view === "syllabus" && lib.syllabus.length
    ? lib.syllabus.map((x) => ({ id: x.id, title: x.title, sub: "", body: x.note, url: x.url }))
    : view === "syllabus"
      ? sessions.map((s) => ({ id: s.id, title: (ar && s.title_ar) || s.title, sub: (ar ? "الحصة " : "Class ") + s.session_number, body: (ar && s.topic_ar) || s.topic, url: null }))
      : view === "lessons"
        ? sessions.map((s, i) => ({ id: s.id, title: (ar && s.title_ar) || s.title, sub: `${fmtLagos(s.starts_at, ar ? "ar" : "en")} · ${s.duration_minutes} min${states[i] === "done" ? " · ✓" : ""}`, body: (ar && s.topic_ar) || s.topic, url: null }))
        : view === "chat" ? [] : lib[view].map((x) => ({ id: x.id, title: x.title, sub: "", body: x.note?.trim().startsWith("<") ? "" : x.note, url: x.url }));

  return (
    <div ref={root} dir={ar ? "rtl" : "ltr"} style={{ background: "#f8fafc", height: `calc(100dvh - ${top}px)`, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <header style={{ background: "linear-gradient(160deg,#0f2d1f,#1a4731)", color: "#fff", textAlign: "center", paddingTop: 3, flexShrink: 0 }}>
        {(onBack || onSettings) && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, paddingInline: 14 }}>
            <div>{onBack && <button type="button" onClick={onBack} className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-bold"><ArrowLeft size={16} /> {ar ? "رجوع" : "Back"}</button>}</div>
            {onSettings && <button type="button" onClick={onSettings} aria-label={ar ? "إعدادات الفصل" : "Class settings"} title={ar ? "إعدادات الفصل" : "Class settings"} className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white"><Settings size={16} /></button>}
          </div>
        )}
        <h1 style={{ fontFamily: SERIF, fontSize: 14, lineHeight: 1.2, fontWeight: 700, margin: "2px 14px 0" }}>{title}</h1>
        {titleAr && <p dir="rtl" style={{ fontFamily: "'Amiri',serif", color: "#C9A84C", fontSize: 11, lineHeight: 1.2, margin: "1px 14px 0" }}>{titleAr}</p>}
        {waiting && (
          <div style={{ maxWidth: 260, margin: "3px auto 0", padding: "0 12px" }}>
            <p style={{ fontSize: 9, opacity: 0.8, marginBottom: 2 }}>{ar ? "تبدأ الحصص بعد" : "Classes begin in"}</p>
            <ClassCountdown compact targetMs={startMs!} labels={ar ? ["يوم", "ساعة", "دقيقة", "ثانية"] : ["Days", "Hours", "Mins", "Secs"]} />
          </div>
        )}
        {!waiting && <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 3 }}>
          <div style={{ width: 110, height: 4, borderRadius: 9, background: "rgba(255,255,255,.2)" }}>
            <div style={{ width: `${sessions.length ? (done / sessions.length) * 100 : 0}%`, height: "100%", borderRadius: 9, background: "#C9A84C" }} />
          </div>
          <span style={{ fontSize: 11, opacity: 0.8 }}>{done}/{sessions.length}</span>
        </div>}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 4 }}>
          {teacherHere && <p role="status" style={{ margin: 0, fontSize: 10, fontWeight: 700, color: "#86efac" }}>● {ar ? "المعلم في الحصة الآن" : "Your teacher is in class now"}</p>}
          {/* Grey until the countdown ends; only the admin can enter early. */}
          <button type="button" onClick={onJoin} disabled={locked || joining} className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-4 text-xs font-bold disabled:cursor-not-allowed" style={locked ? { background: "#9ca3af", color: "#374151" } : { background: "#C9A84C", color: "#0f2d1f" }}>
            {joining ? <Loader2 size={14} className="animate-spin" /> : locked ? <Lock size={14} /> : <Video size={14} />} {ar ? "الحصة" : "Class"}
          </button>
        </div>
        {joinMsg && <p role="alert" style={{ color: "#fecaca", fontSize: 11, margin: "3px 16px 0" }}>{joinMsg}</p>}
        <div role="tablist" style={{ display: "flex", marginTop: 2, overflowX: "auto" }}>
          {tabs.map(([id, label, Icon]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => { setTab(id); setOpen(null); }}
              style={{ flex: "1 1 20%", minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1, padding: "3px 2px", background: "none", border: 0, borderBottom: `3px solid ${view === id ? "#fff" : "transparent"}`, color: view === id ? "#fff" : "rgba(255,255,255,.6)", fontSize: 10, lineHeight: 1.15, fontWeight: 700 }}>
              <span>{locked && id !== "chat" ? <Lock size={12} /> : <Icon size={15} />}{id === "chat" && unread > 0 && <b style={{ marginLeft: 4, borderRadius: 20, background: "#dc2626", color: "#fff", padding: "1px 5px", fontSize: 10 }}>{unread > 99 ? "99+" : unread}</b>}</span><span>{label}</span>
            </button>
          ))}
        </div>
      </header>

      <div role="tabpanel" style={{ flex: 1, minHeight: 0, overflowY: view === "chat" ? "hidden" : "auto", width: "100%", maxWidth: 672, margin: "0 auto", padding: 6, display: "flex", flexDirection: "column", gap: 6 }}>
        {locked && view !== "chat" && <p style={{ flexShrink: 0, textAlign: "center", padding: 24, borderRadius: 16, background: "#fffdf7", color: "#52605a", fontSize: 13 }}><Lock size={20} style={{ margin: "0 auto 8px" }} />{ar ? "هذا القسم مقفل مؤقتًا. سيظهر المحتوى عند انتهاء العد التنازلي." : "This section is locked for now. Its content will appear when the countdown ends."}</p>}
        {view === "chat" && !staffView && <ReadingPushButton compact cohortId={cohortId} code={code} ar={ar} />}
        <div style={{ display: view === "chat" ? "flex" : "none", flex: 1, minHeight: 0, flexDirection: "column" }}><RoomChat cohortId={cohortId} code={code} ar={ar} active={view === "chat"} onUnreadChange={setUnread} /></div>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        {!locked && view !== "chat" && !cards.length && <p style={{ textAlign: "center", color: "#6b7280", padding: 32, fontSize: 14 }}>{ar ? "لم تُضف مواد بعد." : "Nothing added yet."}</p>}
        {!locked && cards.map((c, i) => {
          const [fg, bg, border] = HUES[i % HUES.length];
          return (
            <div key={c.id} style={{ flexShrink: 0, display: "flex", gap: 12, alignItems: "flex-start" }}>
              <span style={{ width: 32, height: 32, flexShrink: 0, borderRadius: "50%", background: fg, color: "#fff", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 800, marginTop: 6 }}>{i + 1}</span>
              <article style={{ flex: 1, minWidth: 0, background: bg, border: `1px solid ${border}`, borderRadius: 15, padding: "9px 11px" }}>
                <button type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)} style={{ display: "flex", width: "100%", gap: 8, alignItems: "center", background: "none", border: 0, textAlign: "start", color: fg, padding: 0 }}>
                  <span style={{ flex: 1 }}>
                    <span style={{ display: "block", fontSize: 12, fontWeight: 800 }}>{c.title}</span>
                    {c.sub && <span style={{ display: "block", fontSize: 10, opacity: 0.75 }}>{c.sub}</span>}
                  </span>
                  <ChevronDown size={16} style={{ transform: open === c.id ? "rotate(180deg)" : undefined }} />
                </button>
                {open === c.id && (
                  <div style={{ marginTop: 8, fontSize: 13, color: "#374151", whiteSpace: "pre-line" }}>
                    {c.body}
                    {c.url && (view !== "recordings" || c.url.startsWith("http")
                      ? <a href={href(c.url)} target="_blank" rel="noopener noreferrer" style={{ display: "block", marginTop: 8, fontWeight: 800, color: fg }}>{ar ? "فتح" : "Open"}</a>
                      : <span style={{ display: "block", marginTop: 8 }}>Sign in to your Tahleem account to watch this recording.</span>)}
                  </div>
                )}
              </article>
            </div>
          );
        })}
        {view !== "chat" && footer}
      </div>
    </div>
  );
}
