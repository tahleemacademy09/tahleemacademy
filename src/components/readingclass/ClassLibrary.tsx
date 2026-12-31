import { ReactNode, useEffect, useState } from "react";
import { ArrowLeft, BookOpen, CalendarDays, ChevronDown, MessageCircle, Lock, FileText, Loader2, Video, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import ClassCountdown, { useNow } from "./ClassCountdown";
import RoomChat from "./RoomChat";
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
  const [tab, setTab] = useState<Tab>("syllabus");
  const view: Tab = locked ? "chat" : tab;
  const [open, setOpen] = useState<string | null>(null);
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
    <div dir={ar ? "rtl" : "ltr"} style={{ background: "#f8fafc", height: "calc(100dvh - 4.5rem)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <header style={{ background: "linear-gradient(160deg,#0f2d1f,#1a4731)", color: "#fff", textAlign: "center", paddingTop: 10, flexShrink: 0 }}>
        {(onBack || onSettings) && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, paddingInline: 14 }}>
            <div>{onBack && <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-bold"><ArrowLeft size={16} /> {ar ? "رجوع" : "Back"}</button>}</div>
            {onSettings && <button type="button" onClick={onSettings} aria-label={ar ? "إعدادات الفصل" : "Class settings"} title={ar ? "إعدادات الفصل" : "Class settings"} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white"><Settings size={19} /></button>}
          </div>
        )}
        <h1 style={{ fontFamily: SERIF, fontSize: 23, fontWeight: 700, margin: "6px 20px 0" }}>{title}</h1>
        {titleAr && <p dir="rtl" style={{ fontFamily: "'Amiri',serif", color: "#C9A84C", fontSize: 18, margin: "4px 20px 0" }}>{titleAr}</p>}
        {waiting && (
          <div style={{ maxWidth: 340, margin: "8px auto 0", padding: "0 14px" }}>
            <p style={{ fontSize: 12, opacity: 0.8, marginBottom: 4 }}>{ar ? "تبدأ الحصص بعد" : "Classes begin in"}</p>
            <ClassCountdown targetMs={startMs!} labels={ar ? ["يوم", "ساعة", "دقيقة", "ثانية"] : ["Days", "Hours", "Mins", "Secs"]} />
          </div>
        )}
        {!waiting && <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 14 }}>
          <div style={{ width: 150, height: 6, borderRadius: 9, background: "rgba(255,255,255,.2)" }}>
            <div style={{ width: `${sessions.length ? (done / sessions.length) * 100 : 0}%`, height: "100%", borderRadius: 9, background: "#C9A84C" }} />
          </div>
          <span style={{ fontSize: 13, opacity: 0.8 }}>{done}/{sessions.length}</span>
        </div>}
        {teacherHere && <p role="status" style={{ margin: "12px 0 0", fontSize: 13, fontWeight: 700, color: "#86efac" }}>● {ar ? "المعلم في الحصة الآن" : "Your teacher is in class now"}</p>}
        {(!waiting || staffView || teacherHere) && <button type="button" onClick={onJoin} disabled={joining} className="mt-4 inline-flex min-h-12 items-center gap-2 rounded-2xl px-9 text-base font-bold disabled:opacity-60" style={{ background: "#C9A84C", color: "#0f2d1f", boxShadow: "0 8px 24px rgba(201,168,76,.35)" }}>
          {joining ? <Loader2 size={18} className="animate-spin" /> : <Video size={18} />} {ar ? "الحصة" : "Class"}
        </button>}
        {joinMsg && <p role="alert" style={{ color: "#fecaca", fontSize: 13, margin: "8px 16px 0" }}>{joinMsg}</p>}
        <div role="tablist" style={{ display: "flex", marginTop: 10, overflowX: "auto" }}>
          {tabs.map(([id, label, Icon]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} disabled={locked && id !== "chat"} onClick={() => { setTab(id); setOpen(null); }}
              style={{ flex: "1 0 auto", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 8px", background: "none", border: 0, borderBottom: `3px solid ${view === id ? "#fff" : "transparent"}`, color: view === id ? "#fff" : "rgba(255,255,255,.6)", fontSize: 13, fontWeight: 700 }}>
              {locked && id !== "chat" ? <Lock size={13} /> : <Icon size={15} />} {label}
            </button>
          ))}
        </div>
      </header>

      <div role="tabpanel" style={{ flex: 1, minHeight: 0, overflowY: view === "chat" ? "hidden" : "auto", width: "100%", maxWidth: 672, margin: "0 auto", padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        {locked && <p style={{ flexShrink: 0, textAlign: "center", fontSize: 12, color: "#6b7280" }}>{ar ? "يُفتح المنهج والدروس والمواد والتسجيلات عند انتهاء العد التنازلي." : "Syllabus, lessons, materials and recordings open when the countdown ends."}</p>}
        {view === "chat" && <RoomChat cohortId={cohortId} code={code} ar={ar} />}
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        {view !== "chat" && !cards.length && <p style={{ textAlign: "center", color: "#6b7280", padding: 32, fontSize: 14 }}>{ar ? "لم تُضف مواد بعد." : "Nothing added yet."}</p>}
        {cards.map((c, i) => {
          const [fg, bg, border] = HUES[i % HUES.length];
          return (
            <div key={c.id} style={{ flexShrink: 0, display: "flex", gap: 12, alignItems: "flex-start" }}>
              <span style={{ width: 38, height: 38, flexShrink: 0, borderRadius: "50%", background: fg, color: "#fff", display: "grid", placeItems: "center", fontSize: 12, fontWeight: 800, marginTop: 8 }}>{i + 1}</span>
              <article style={{ flex: 1, minWidth: 0, background: bg, border: `1px solid ${border}`, borderRadius: 18, padding: "12px 14px" }}>
                <button type="button" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)} style={{ display: "flex", width: "100%", gap: 8, alignItems: "center", background: "none", border: 0, textAlign: "start", color: fg, padding: 0 }}>
                  <span style={{ flex: 1 }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 800 }}>{c.title}</span>
                    {c.sub && <span style={{ display: "block", fontSize: 12, opacity: 0.75 }}>{c.sub}</span>}
                  </span>
                  <ChevronDown size={18} style={{ transform: open === c.id ? "rotate(180deg)" : undefined }} />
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
