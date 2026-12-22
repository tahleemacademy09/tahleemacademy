import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { BookOpen, GraduationCap, Mic, Plus, ChevronDown, Trophy, CalendarClock, Loader2 } from "lucide-react";
import MusabaqahCategoryHub from "@/components/musabaqah/MusabaqahCategoryHub";
import { MusabaqahShell, MusabaqahHeader, MusabaqahButton, ACCENT } from "@/components/musabaqah/MusabaqahKit";

const GOLD = "#c9a84c";
type CompetitionType = "quran" | "general" | "quiz";

export default function MusabaqahHub() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const isStaff = hasRole("admin") || hasRole("teacher");
  const [type, setType] = useState<CompetitionType>("quran");
  const [events, setEvents] = useState<any[] | null>(null);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [refreshEvents, setRefreshEvents] = useState(0);

  useEffect(() => {
    let active = true;
    setEvents(null);
    setEventsError(null);
    const load = async () => {
      let query = supabase
        .from("general_musabaqah_events")
        .select("id,title,subject,topic,status,start_time,competition_date,category_targets,created_at");
      if (!isStaff) query = query.in("status", ["registration_open", "registration_closed", "in_progress", "paused", "revealing", "completed"]);
      const { data, error } = await query.order("created_at", { ascending: false });
      if (!active) return;
      if (error) {
        console.error("Could not load Musabaqah competitions:", error.message);
        setEventsError(error.message);
        setEvents([]);
        return;
      }
      setEvents(data || []);
    };
    void load();
    return () => { active = false; };
  }, [isStaff, refreshEvents]);

  // Staff enter through one Create New screen. Quiz keeps its existing flow;
  // Qur'an and General Subject use their dedicated competition setup flows.
  if (isStaff) {
    const destinations: Record<CompetitionType, string> = {
      quran: "/musabaqah/quran/new",
      general: "/musabaqah/general/new",
      quiz: "/musabaqah/quiz",
    };
    const selected = {
      quran: { title: "Qur’an Musābaqah", arabic: "مسابقة القرآن الكريم", detail: "Recitation, memorisation, Tajweed and Qur’anic performance.", accent: ACCENT.quran, icon: <Mic size={22} /> },
      general: { title: "General Subject Musābaqah", arabic: "مسابقة المواد", detail: "Hadith, Fiqh, Tawheed, Nahw, Seerah and other non-Qur’an subjects.", accent: ACCENT.subject, icon: <GraduationCap size={22} /> },
      quiz: { title: "Quiz Musābaqah", arabic: "مسابقة الأسئلة", detail: "Keep using the existing quiz creation and management experience.", accent: GOLD, icon: <BookOpen size={22} /> },
    }[type];

    return (
      <MusabaqahShell maxWidth={560}>
        <MusabaqahHeader title="Al-Musābaqah" arabic="المسابقة الإسلامية"
          subtitle="Create a new competition. Choose its type to open the correct setup."
          icon={<Trophy size={30} />} accent={GOLD} />
        <section className="rounded-2xl border p-4 sm:p-5" style={{ background: "rgba(22,61,40,.62)", borderColor: "rgba(201,168,76,.35)" }}>
          <label htmlFor="musabaqah-type" className="mb-2 block text-sm font-extrabold text-white">Competition type</label>
          <div className="relative">
            <select id="musabaqah-type" value={type} onChange={e => setType(e.target.value as CompetitionType)}
              className="w-full appearance-none rounded-xl border border-white/15 bg-[#102c1d] px-4 py-3.5 pr-11 text-sm font-bold text-white outline-none focus:border-[#c9a84c]">
              <option value="quran">Qur’an Musābaqah</option>
              <option value="general">General Subject Musābaqah</option>
              <option value="quiz">Quiz Musābaqah</option>
            </select>
            <ChevronDown size={17} className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-white/60" />
          </div>
          <div className="mt-4 rounded-xl border p-3" style={{ borderColor: selected.accent + "55", background: selected.accent + "10" }}>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ color: selected.accent, background: selected.accent + "20" }}>{selected.icon}</span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-white">{selected.title}</p>
                <p className="text-xs font-bold" style={{ color: selected.accent }} dir="rtl">{selected.arabic}</p>
              </div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-white/60">{selected.detail}</p>
          </div>
          <MusabaqahButton variant="primary" accent={selected.accent} onClick={() => navigate(destinations[type])}>
            <Plus size={17} /> Create New
          </MusabaqahButton>
        </section>

        <section className="mt-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-white">Created competitions</h2>
              <p className="text-[11px] text-white/50">All Qur’an and General Subject competitions appear together here.</p>
            </div>
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/70">{events?.length ?? "…"}</span>
          </div>
          {events === null ? (
            <div className="flex justify-center py-8"><Loader2 className="animate-spin text-white/60" size={20} /></div>
          ) : eventsError ? (
            <div className="rounded-xl border border-red-300/20 bg-red-400/[.06] px-4 py-4 text-center">
              <p className="text-xs font-bold text-white">Could not load competitions</p>
              <p className="mt-1 break-words text-[11px] text-white/55">{eventsError}</p>
              <button type="button" onClick={() => setRefreshEvents(v => v + 1)} className="mt-3 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-bold text-white/80">Try again</button>
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-white/[.04] px-4 py-6 text-center text-xs text-white/50">No competitions created yet.</div>
          ) : (
            <div className="grid gap-2">
              {events.map(event => {
                const isQuran = Boolean((event.category_targets as any)?.quran) || /quran|qur’an|قرآن|قران/i.test(String(event.subject || ""));
                const kind = isQuran ? "Qur’an" : "General Subject";
                const tone = isQuran ? ACCENT.quran : ACCENT.subject;
                const status = ({
                  draft: "Setting up",
                  registration_open: "Registration open",
                  registration_closed: "Registration closed",
                  in_progress: "Live",
                  paused: "Paused",
                  revealing: "Revealing",
                  completed: "Finished",
                  archived: "Archived",
                } as Record<string, string>)[event.status] || event.status || "Unknown";
                return (
                  <button key={event.id} type="button"
                    onClick={() => navigate(isQuran ? "/musabaqah/quran/" + event.id : "/musabaqah/general/" + event.id)}
                    className="w-full rounded-xl border p-3 text-left transition-colors hover:bg-white/[.07]"
                    style={{ borderColor: tone + "55", background: "rgba(255,255,255,.035)" }}>
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 flex-1 text-sm font-bold text-white">{event.title}</span>
                      <span className="shrink-0 rounded-full px-2 py-1 text-[10px] font-extrabold" style={{ color: tone, background: tone + "20" }}>{kind}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/55">
                      <span>{status}</span>
                      {event.subject && !isQuran && <span>{event.subject}</span>}
                      {event.start_time && <span className="inline-flex items-center gap-1"><CalendarClock size={11} />{new Date(event.start_time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </MusabaqahShell>
    );
  }


  const publishedEvents = (events || []).filter(event =>
    ["registration_open", "registration_closed", "in_progress", "paused", "revealing", "completed"].includes(event.status)
  );

  return (
    <MusabaqahShell>
      <MusabaqahHeader title="Al-Musābaqah" arabic="المسابقة الإسلامية"
        subtitle="Choose an available competition created by the academy." icon={<Trophy size={30}/>} accent={GOLD}/>
      <section className="mb-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-white">Available competitions</h2>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-white/70">{publishedEvents.length}</span>
        </div>
        {events === null ? (
          <div className="flex justify-center py-7"><Loader2 className="animate-spin text-white/60" size={20}/></div>
        ) : eventsError ? (
          <div className="rounded-xl border border-red-300/20 bg-red-400/[.06] p-4 text-center text-xs text-white/70">
            Competitions could not be loaded. <button className="ml-1 underline" onClick={() => setRefreshEvents(v => v + 1)}>Try again</button>
          </div>
        ) : publishedEvents.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/[.04] p-5 text-center text-xs text-white/55">
            No competitions are currently available. Please check again later.
          </div>
        ) : (
          <div className="grid gap-2">
            {publishedEvents.map(event => {
              const targets = (event.category_targets || {}) as any;
              const isQuran = Boolean(targets.quran) || /quran|qur’an|قرآن|قران/i.test(String(event.subject || ""));
              const kind = isQuran ? "Qur’an Musābaqah" : "General Subject Musābaqah";
              const tone = isQuran ? ACCENT.quran : ACCENT.subject;
              const status = ({registration_open:"Registration open",registration_closed:"Registration closed",in_progress:"Live now",paused:"Paused",revealing:"Results announcement",completed:"Completed"} as Record<string,string>)[event.status] || event.status;
              return (
                <button key={event.id} type="button"
                  onClick={() => navigate(isQuran ? "/student/musabaqah/quran" : "/student/musabaqah/general")}
                  className="w-full rounded-xl border p-3 text-left transition-colors hover:bg-white/[.07]"
                  style={{borderColor:tone+"66",background:"rgba(255,255,255,.045)"}}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 flex-1 text-sm font-bold text-white">{event.title}</span>
                    <span className="shrink-0 rounded-full px-2 py-1 text-[10px] font-extrabold" style={{color:tone,background:tone+"20"}}>{kind}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/55">
                    <span>{status}</span>
                    {event.subject && !isQuran && <span>{event.subject}</span>}
                    {event.start_time && <span>{new Date(event.start_time).toLocaleString([], {dateStyle:"medium",timeStyle:"short"})}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
      <MusabaqahCategoryHub
        title="Competition categories" arabic="أنواع المسابقات"
        description="Browse competitions by category." showHallOfFame
        options={[
          { id:"quiz",icon:<BookOpen size={25}/>,title:"Quiz Musābaqah",arabic:"مسابقة الأسئلة",description:"Quizzes covering Qur’an and Islamic and academic subjects.",action:"Open quizzes",path:"/live-quiz",accent:GOLD },
          { id:"quran",icon:<Mic size={25}/>,title:"Qur’an Musābaqah",arabic:"مسابقة القرآن الكريم",description:"Qur’an recitation, memorisation and Qur’anic performance.",action:"View Qur’an competitions",path:"/student/musabaqah/quran",accent:ACCENT.quran },
          { id:"general-subject",icon:<GraduationCap size={25}/>,title:"General Subject Musābaqah",arabic:"مسابقة المواد الشرعية",description:"Hadith, Fiqh, Tawheed, Seerah, Nahw and other subjects.",action:"View subject competitions",path:"/student/musabaqah/general",accent:ACCENT.subject },
        ]}
      />
    </MusabaqahShell>
  );
}

