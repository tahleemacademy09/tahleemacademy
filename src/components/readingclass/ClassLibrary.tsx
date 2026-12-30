import { useEffect, useState } from "react";
import { BookOpen, CalendarDays, Clock3, FileText, PlayCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fmtLagos, fmtLocal } from "@/lib/readingClass";

type Item = { id: string; title: string; note?: string | null; url?: string | null };
type Session = { id: string; session_number: number; title: string; title_ar: string | null; topic: string | null; topic_ar: string | null; starts_at: string; duration_minutes: number; has_link: boolean };
type Library = Record<"syllabus" | "materials" | "recordings", Item[]>;
type Tab = "syllabus" | "materials" | "recordings" | "schedule";

const tabs: { id: Tab; label: string; Icon: typeof BookOpen }[] = [
  { id: "syllabus", label: "Syllabus", Icon: BookOpen },
  { id: "materials", label: "Materials", Icon: FileText },
  { id: "recordings", label: "Recordings", Icon: PlayCircle },
  { id: "schedule", label: "Schedule", Icon: CalendarDays },
];

export default function ClassLibrary({ cohortId, code, sessions = [], states = [], lang = "en", onJoin, canJoin, joinMsg = "" }: {
  cohortId: string; code: string; sessions?: Session[]; states?: string[]; lang?: string;
  onJoin?: (session: Session) => void; canJoin?: (session: Session, state: string) => boolean; joinMsg?: string;
}) {
  const [lib, setLib] = useState<Library | null>(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState<Tab>("syllabus");
  useEffect(() => {
    void (supabase as any).rpc("get_reading_class_library", { p_cohort_id: cohortId, p_code: code })
      .then(({ data, error }: any) => (error ? setError(error.message) : setLib(data)));
  }, [cohortId, code]);
  if (error) return <p role="alert" className="text-sm text-rose-700">{error}</p>;
  if (!lib) return <div className="h-20 animate-pulse rounded-2xl bg-emerald-50" />;
  const href = (u: string) => (u.startsWith("http") ? u : supabase.storage.from("subject-materials").getPublicUrl(u).data.publicUrl);
  const items = active === "schedule" ? [] : lib[active];
  const currentIndex = sessions.findIndex((s, i) => canJoin?.(s, states[i] || "upcoming"));
  const currentSession = currentIndex >= 0 ? sessions[currentIndex] : null;
  return (
    <section className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm">
      <header className="relative overflow-hidden bg-emerald-950 px-4 pb-5 pt-5 text-center text-white">
        <p className="text-xs font-semibold tracking-wide text-emerald-100">{lang === "ar" ? "أكاديمية التعليم" : "TAHLEEM ACADEMY"}</p>
        <h2 className="mt-2 text-2xl font-black">{lang === "ar" ? "دورة القراءة القرآنية" : "Quran Reading Class"}</h2>
        <p className="mt-1 text-xs text-emerald-100/80">{lang === "ar" ? "تعلّم القراءة خطوة بخطوة" : "Learn to read the Qur’an step by step"}</p>
        {currentSession ? (
          <button type="button" onClick={() => onJoin?.(currentSession)} className="mx-auto mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-400 px-7 text-sm font-black text-emerald-950 shadow-lg shadow-amber-500/20">
            <PlayCircle size={17}/>{lang === "ar" ? "انضم إلى الحصة" : "Join Class"}
          </button>
        ) : (
          <div className="mx-auto mt-4 inline-flex min-h-10 items-center rounded-xl bg-white/10 px-5 text-xs font-semibold text-emerald-50">
            {lang === "ar" ? "ستظهر أزرار الانضمام عند فتح الحصة" : "The Join Class button appears when the session opens"}
          </div>
        )}
        {currentSession && <p className="mt-2 text-[11px] text-emerald-100">{lang === "ar" ? (currentSession.title_ar || currentSession.title) : currentSession.title}</p>}
      </header>
      <div className="grid grid-cols-4 border-b border-emerald-100 bg-emerald-950 text-white" role="tablist" aria-label="Class resources and schedule">
        {tabs.map(({ id, label, Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={active === id} onClick={() => setActive(id)}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 border-b-[3px] px-1 py-2 text-[10px] font-bold sm:flex-row sm:text-xs ${active === id ? "border-amber-300 bg-white/10 text-white" : "border-transparent text-white/65"}`}>
            <Icon size={16} /> <span>{label}</span>{id !== "schedule" && <span className="rounded-full bg-white/15 px-1.5 text-[10px]">{lib[id].length}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="space-y-2 p-3">
        {active === "schedule" ? (
          <>
            <p className="px-1 pb-1 text-xs text-gray-500">{lang === "ar" ? "الأوقات بتوقيت لاغوس (WAT)، ويظهر توقيتك المحلي أسفلها." : "Times shown in Lagos time (WAT); your local time is underneath."}</p>
            {sessions.length ? sessions.map((s, i) => {
              const st = states[i] || "upcoming";
              const palette = ["border-blue-200 bg-blue-50/70", "border-emerald-200 bg-emerald-50/70", "border-violet-200 bg-violet-50/70", "border-amber-200 bg-amber-50/70", "border-rose-200 bg-rose-50/70"];
              const statusStyle = st === "live" ? "bg-rose-100 text-rose-700" : st === "next" ? "bg-emerald-100 text-emerald-800" : st === "done" ? "bg-gray-100 text-gray-600" : "bg-amber-100 text-amber-800";
              const statusLabel = st === "live" ? (lang === "ar" ? "مباشر" : "Live") : st === "next" ? (lang === "ar" ? "التالية" : "Next") : st === "done" ? (lang === "ar" ? "انتهت" : "Done") : (lang === "ar" ? "قادمة" : "Upcoming");
              return <article key={s.id} className={`rounded-2xl border p-3 shadow-sm ${palette[i % palette.length]} ${st === "done" ? "opacity-60" : ""} ${st === "next" || st === "live" ? "ring-1 ring-emerald-600" : ""}`}>
                <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="text-[10px] font-black uppercase tracking-wide text-emerald-800">{lang === "ar" ? "الحصة" : "Session"} {s.session_number}</div><h3 className="text-sm font-bold text-gray-900">{lang === "ar" ? (s.title_ar || s.title) : s.title}</h3>{(s.topic || s.topic_ar) && <p className="mt-1 text-xs text-gray-600">{lang === "ar" ? (s.topic_ar || s.topic || "") : (s.topic || s.topic_ar || "")}</p>}</div><span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black ${statusStyle}`}>{statusLabel}</span></div>
                <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-gray-800"><Clock3 size={13}/>{fmtLagos(s.starts_at, lang === "ar" ? "ar" : "en")} · {s.duration_minutes} {lang === "ar" ? "دقيقة" : "min"}</div><div className="text-[11px] text-gray-500">{fmtLocal(s.starts_at)}</div>
                {canJoin?.(s, st) && <button type="button" onClick={() => onJoin?.(s)} className="mt-2 min-h-9 rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white">{lang === "ar" ? "انضم إلى الحصة" : "Join class"}</button>}
              </article>;
            }) : <div className="rounded-xl bg-gray-50 px-4 py-8 text-center"><CalendarDays className="mx-auto mb-2 text-emerald-800" size={24}/><p className="text-sm font-semibold text-gray-700">{lang === "ar" ? "لم يُعلن الجدول بعد." : "The class schedule will appear here."}</p></div>}
            {joinMsg && <p role="alert" className="px-1 text-sm text-rose-700">{joinMsg}</p>}
          </>
        ) : items.length ? items.map((item, index) => (
          <article key={item.id} className="flex gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-xs font-black text-white">{index + 1}</div>
            <div className="min-w-0 flex-1"><h3 className="text-sm font-bold text-emerald-950">{item.title}</h3>
              {item.note && !item.note.trim().startsWith("<") && <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-gray-600">{item.note}</p>}
              {item.url && (active !== "recordings" || item.url.startsWith("http") ? <a className="mt-2 inline-flex min-h-8 items-center rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white" href={href(item.url)} target="_blank" rel="noopener noreferrer">Open {active === "syllabus" ? "syllabus" : active === "materials" ? "material" : "recording"}</a> : <p className="mt-2 text-xs text-gray-500">Sign in to your Tahleem account to watch this recording.</p>)}
            </div>
          </article>
        )) : <div className="rounded-xl bg-gray-50 px-4 py-8 text-center"><BookOpen className="mx-auto mb-2 text-emerald-800" size={24}/><p className="text-sm font-semibold text-gray-700">Nothing added yet.</p><p className="mt-1 text-xs text-gray-500">New class updates will appear here.</p></div>}
      </div>
    </section>
  );
}
