import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase as typedSupabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, BookOpen, CalendarDays, CheckCircle2, Clock3, Plus, RefreshCw, Trophy, Users, Medal } from "lucide-react";

const supabase: any = typedSupabase;
type Category = { id: string; category: "quran" | "hadith"; enabled: boolean; scope: any };
type EventRow = {
  id: string; title: string; month_label: string; description: string | null; status: string;
  registration_opens_at: string | null; registration_closes_at: string | null;
  preliminary_starts_at: string | null; final_starts_at: string | null;
  qualifiers_per_level: number; monthly_musabaqah_categories: Category[];
};
type EntryRow = { id: string; event_id: string; category_id: string; student_name: string; class_name: string; level_name: string; status: string; preliminary_score: number | null; final_score: number | null; final_rank: number | null; approved_qualifier: boolean };
type FixtureRow = { id: string; category_id: string; stage: string; entry_id: string; fixture_number: number; group_label: string | null; status: string };

const stages = ["draft", "registration_open", "registration_closed", "preliminary", "qualification_review", "final", "completed", "archived"];
const stageLabel: Record<string, string> = {
  draft: "Draft", registration_open: "Registration open", registration_closed: "Registration closed",
  preliminary: "Preliminary stage", qualification_review: "Reviewing qualifiers",
  final: "Final stage", completed: "Completed", archived: "Archived",
};
const localDate = (value: string | null) => value ? new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }) : "Not scheduled";
const isOpen = (e: EventRow) => e.status === "registration_open" &&
  (!e.registration_opens_at || Date.now() >= new Date(e.registration_opens_at).getTime()) &&
  (!e.registration_closes_at || Date.now() < new Date(e.registration_closes_at).getTime());
const currentStageLabel = (e: EventRow) => {
  if (e.status === "registration_open" && e.registration_opens_at && Date.now() < new Date(e.registration_opens_at).getTime()) return "Registration scheduled";
  if (e.status === "registration_open" && e.registration_closes_at && Date.now() >= new Date(e.registration_closes_at).getTime()) return "Registration closed";
  return stageLabel[e.status] || e.status;
};

export default function MonthlyMusabaqah() {
  const { user, hasRole } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const isAdmin = hasRole("admin");
  const [events, setEvents] = useState<EventRow[]>([]);
  const [myEntries, setMyEntries] = useState<EntryRow[]>([]);
  const [adminEntries, setAdminEntries] = useState<EntryRow[]>([]);
  const [fixtures, setFixtures] = useState<FixtureRow[]>([]);
  const [scoreDrafts, setScoreDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [, setClock] = useState(Date.now());
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({
    title: "Monthly Musābaqah", month_label: "", description: "",
    registration_opens_at: "", registration_closes_at: "",
    preliminary_starts_at: "", final_starts_at: "", qualifiers_per_level: "1",
    quran: true, hadith: true,
  });
  const [className, setClassName] = useState("");
  const [levelName, setLevelName] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from("monthly_musabaqah_events")
      .select("id,title,month_label,description,status,registration_opens_at,registration_closes_at,preliminary_starts_at,final_starts_at,qualifiers_per_level,monthly_musabaqah_categories(id,category,enabled,scope)")
      .neq("status", "archived").order("created_at", { ascending: false });
    if (error) toast({ title: "Could not load Monthly Musābaqah", description: error.message, variant: "destructive" });
    else setEvents((data || []) as EventRow[]);
    if (user?.id) {
      const profileResult = await supabase.from("profiles").select("full_name,level,course_level").eq("user_id", user.id).maybeSingle();
      if (profileResult.data) {
        setClassName((v) => v || profileResult.data.level || "");
        setLevelName((v) => v || profileResult.data.course_level || profileResult.data.level || "");
      }
      const mine = await supabase.from("monthly_musabaqah_entries")
        .select("id,event_id,category_id,status").eq("student_id", user.id);
      if (!mine.error) setMyEntries(mine.data || []);
    }
    if (data?.length) {
      const ids = data.map((e: EventRow) => e.id);
      const [entryResult, fixtureResult] = await Promise.all([
        supabase.from("monthly_musabaqah_entries").select("id,event_id,category_id,student_name,class_name,level_name,status,preliminary_score,final_score,final_rank,approved_qualifier").in("event_id", ids),
        supabase.from("monthly_musabaqah_fixtures").select("id,category_id,stage,entry_id,fixture_number,group_label,status").in("event_id", ids).order("fixture_number"),
      ]);
      if (!entryResult.error) setAdminEntries(entryResult.data || []);
      if (!fixtureResult.error) setFixtures(fixtureResult.data || []);
    }
    setLoading(false);
  }, [user?.id, isAdmin, toast]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const timer = window.setInterval(() => setClock(Date.now()), 30000); return () => window.clearInterval(timer); }, []);

  const createEvent = async () => {
    if (!draft.title.trim() || !draft.month_label.trim() || (!draft.quran && !draft.hadith)) {
      toast({ title: "Complete the title, month and at least one category.", variant: "destructive" }); return;
    }
    if (!draft.registration_opens_at || !draft.registration_closes_at) { toast({ title: "Set both registration opening and closing times.", variant: "destructive" }); return; }
    if (draft.registration_opens_at >= draft.registration_closes_at) {
      toast({ title: "Registration must close after it opens.", variant: "destructive" }); return;
    }
    if (draft.preliminary_starts_at && new Date(draft.preliminary_starts_at) < new Date(draft.registration_closes_at)) { toast({ title: "The preliminary stage must begin after registration closes.", variant: "destructive" }); return; }
    if (draft.preliminary_starts_at && draft.final_starts_at && new Date(draft.final_starts_at) <= new Date(draft.preliminary_starts_at)) { toast({ title: "The final must begin after the preliminary stage.", variant: "destructive" }); return; }
    setSaving(true);
    const { data, error } = await supabase.from("monthly_musabaqah_events").insert({
      title: draft.title.trim(), month_label: draft.month_label.trim(), description: draft.description.trim() || null,
      registration_opens_at: draft.registration_opens_at ? new Date(draft.registration_opens_at).toISOString() : null,
      registration_closes_at: draft.registration_closes_at ? new Date(draft.registration_closes_at).toISOString() : null,
      preliminary_starts_at: draft.preliminary_starts_at ? new Date(draft.preliminary_starts_at).toISOString() : null,
      final_starts_at: draft.final_starts_at ? new Date(draft.final_starts_at).toISOString() : null,
      qualifiers_per_level: Number(draft.qualifiers_per_level) || 1, created_by: user?.id,
    }).select("id").single();
    if (!error && data?.id) {
      const categories = [
        ...(draft.quran ? [{ event_id: data.id, category: "quran", scope: { surah: "Al-‘Ankabūt", juz: "Tabārak to An-Nās", tajwid: true, tafsir: true }, scoring_criteria: { recitation: 60, tajwid: 20, tafsir: 20 } }] : []),
        ...(draft.hadith ? [{ event_id: data.id, category: "hadith", scope: { collection: "Imām An-Nawawī’s Forty Hadith", hadith_start: 1, hadith_end: 10, narrators: true }, scoring_criteria: { hadith_knowledge: 70, narrators: 30 } }] : []),
      ];
      const catResult = await supabase.from("monthly_musabaqah_categories").insert(categories);
      if (catResult.error) toast({ title: "Event created, but categories need attention", description: catResult.error.message, variant: "destructive" });
      else toast({ title: "Monthly Musābaqah created" });
      setShowCreate(false); await load();
    } else toast({ title: "Could not create event", description: error?.message, variant: "destructive" });
    setSaving(false);
  };

  const updateStage = async (event: EventRow, status: string) => {
    const { error } = await supabase.from("monthly_musabaqah_events").update({ status, updated_at: new Date().toISOString() }).eq("id", event.id);
    if (error) toast({ title: "Stage update failed", description: error.message, variant: "destructive" });
    else { toast({ title: `Stage updated: ${stageLabel[status]}` }); await load(); }
  };

  const savePreliminaryScore = async (entry: EntryRow) => {
    const raw = scoreDrafts[entry.id] ?? String(entry.preliminary_score ?? "");
    const score = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(score) || score < 0) {
      toast({ title: "Enter a valid non-negative score.", variant: "destructive" }); return;
    }
    const { error } = await supabase.from("monthly_musabaqah_entries")
      .update({ preliminary_score: score, updated_at: new Date().toISOString() }).eq("id", entry.id);
    if (error) toast({ title: "Score could not be saved", description: error.message, variant: "destructive" });
    else { toast({ title: "Preliminary score saved" }); await load(); }
  };

  const generatePreliminaryFixtures = async (event: EventRow) => {
    const { data, error } = await supabase.rpc("monthly_musabaqah_generate_preliminary_fixtures", { p_event_id: event.id });
    if (error) toast({ title: "Could not generate preliminary fixtures", description: error.message, variant: "destructive" });
    else { toast({ title: "Class-based preliminary fixtures generated", description: `${data} participant fixture(s) created across their classes.` }); await load(); }
  };

  const saveFinalScore = async (entry: EntryRow) => {
    const raw = scoreDrafts[`final:${entry.id}`] ?? String(entry.final_score ?? "");
    const score = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(score) || score < 0) {
      toast({ title: "Enter a valid final score.", variant: "destructive" }); return;
    }
    const { error } = await supabase.from("monthly_musabaqah_entries")
      .update({ final_score: score, updated_at: new Date().toISOString() }).eq("id", entry.id);
    if (error) toast({ title: "Final score could not be saved", description: error.message, variant: "destructive" });
    else { toast({ title: "Final score saved" }); await load(); }
  };

  const generateFinalFixtures = async (category: Category) => {
    const { data, error } = await supabase.rpc("monthly_musabaqah_generate_final_fixtures", { p_category_id: category.id });
    if (error) toast({ title: "Could not generate final fixtures", description: error.message, variant: "destructive" });
    else { toast({ title: "Final fixtures generated", description: `${data} student(s) qualified across their levels.` }); await load(); }
  };

  const rankFinalists = async (category: Category) => {
    const { data, error } = await supabase.rpc("monthly_musabaqah_rank_finalists", { p_category_id: category.id });
    if (error) toast({ title: "Could not rank final results", description: error.message, variant: "destructive" });
    else { toast({ title: "Final rankings calculated", description: `${data} finalist result(s) ranked.` }); await load(); }
  };

  const register = async (event: EventRow, category: Category) => {
    if (!user?.id || !className.trim() || !levelName.trim()) {
      toast({ title: "Enter your class and level before registering.", variant: "destructive" }); return;
    }
    const studentName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Student";
    const { error } = await supabase.from("monthly_musabaqah_entries").insert({
      event_id: event.id, category_id: category.id, student_id: user.id,
      student_name: studentName, class_name: className.trim(), level_name: levelName.trim(),
    });
    if (error) toast({ title: "Registration failed", description: error.message, variant: "destructive" });
    else { toast({ title: `Registered for ${category.category === "quran" ? "Qur’an" : "Hadith"} Musābaqah` }); await load(); }
  };

  const currentName = useMemo(() => user?.user_metadata?.full_name || user?.user_metadata?.name || "", [user]);
  return (
    <main className="min-h-screen bg-[#071d14] text-white px-4 py-5 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/80"><ArrowLeft size={16}/> Back</button>
        <header className="rounded-3xl border border-emerald-400/25 bg-gradient-to-br from-emerald-950 to-[#102d20] p-5 sm:p-7">
          <div className="flex items-center gap-3 text-emerald-300"><Trophy size={22}/><span className="text-xs font-bold uppercase tracking-[.2em]">Tahleem Academy</span></div>
          <h1 className="mt-3 text-2xl font-black sm:text-3xl">Monthly Musābaqah</h1>
          <p className="mt-1 text-sm text-emerald-100/65">المسابقة الشهرية · Qur’an and Hadith · Preliminary and Final</p>
          <p className="mt-3 max-w-xl text-sm leading-6 text-white/65">Register for your category, follow your class-based preliminary fixture, and track qualification to the final.</p>
          {isAdmin && <button onClick={() => setShowCreate(v => !v)} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-emerald-950"><Plus size={17}/> Create monthly event</button>}
        </header>

        {showCreate && isAdmin && <section className="space-y-3 rounded-2xl border border-emerald-400/25 bg-white/[.04] p-4">
          <h2 className="font-bold">Set up the monthly competition</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Competition title"><input className={input} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></Field>
            <Field label="Month / edition"><input className={input} placeholder="January 2027" value={draft.month_label} onChange={e=>setDraft({...draft,month_label:e.target.value})}/></Field>
            <Field label="Registration opens"><input className={input} type="datetime-local" value={draft.registration_opens_at} onChange={e=>setDraft({...draft,registration_opens_at:e.target.value})}/></Field>
            <Field label="Registration closes"><input className={input} type="datetime-local" value={draft.registration_closes_at} onChange={e=>setDraft({...draft,registration_closes_at:e.target.value})}/></Field>
            <Field label="Preliminary begins"><input className={input} type="datetime-local" value={draft.preliminary_starts_at} onChange={e=>setDraft({...draft,preliminary_starts_at:e.target.value})}/></Field>
            <Field label="Final begins"><input className={input} type="datetime-local" value={draft.final_starts_at} onChange={e=>setDraft({...draft,final_starts_at:e.target.value})}/></Field>
            <Field label="Qualifiers per level"><input className={input} type="number" min="1" max="10" value={draft.qualifiers_per_level} onChange={e=>setDraft({...draft,qualifiers_per_level:e.target.value})}/></Field>
            <Field label="Description"><input className={input} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></Field>
          </div>
          <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={draft.quran} onChange={e=>setDraft({...draft,quran:e.target.checked})}/> Qur’an</label><label className="flex items-center gap-2"><input type="checkbox" checked={draft.hadith} onChange={e=>setDraft({...draft,hadith:e.target.checked})}/> Hadith</label></div>
          <div className="flex gap-2"><button disabled={saving} onClick={createEvent} className="rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-emerald-950">{saving ? "Creating…" : "Create event"}</button><button onClick={()=>setShowCreate(false)} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm">Cancel</button></div>
        </section>}

        {loading ? <div className="py-16 text-center text-sm text-white/50">Loading competitions…</div> :
          events.length === 0 ? <div className="rounded-2xl border border-white/10 p-8 text-center text-sm text-white/55">No Monthly Musābaqah has been published yet.</div> :
          events.map(event => <section key={event.id} className="space-y-4 rounded-2xl border border-emerald-400/20 bg-[#102b1e] p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-xs font-bold uppercase tracking-wider text-emerald-300">{event.month_label}</div><h2 className="mt-1 text-xl font-extrabold">{event.title}</h2>{event.description && <p className="mt-1 text-sm text-white/55">{event.description}</p>}</div><span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-xs font-semibold text-emerald-200">{currentStageLabel(event)}</span></div>
            <div className="grid gap-2 text-xs text-white/60 sm:grid-cols-3"><div className="flex gap-2"><Clock3 size={14}/> Opens: {localDate(event.registration_opens_at)}</div><div className="flex gap-2"><CalendarDays size={14}/> Preliminary: {localDate(event.preliminary_starts_at)}</div><div className="flex gap-2"><Trophy size={14}/> Final: {localDate(event.final_starts_at)}</div></div>
            {!isAdmin && <div className="grid gap-3 rounded-xl border border-white/10 bg-black/10 p-3 sm:grid-cols-2">
              <Field label="Your class"><input className={input} value={className} readOnly placeholder="Set in your student profile"/></Field>
              <Field label="Your level"><input className={input} value={levelName} readOnly placeholder="Set in your student profile"/></Field>
            </div>}
            <div className="grid gap-2 sm:grid-cols-2">
              {(event.monthly_musabaqah_categories || []).filter(c=>c.enabled).map(category => {
                const mine = myEntries.find(en=>en.event_id===event.id && en.category_id===category.id);
                const open = isOpen(event);
                return <div key={category.id} className="rounded-xl border border-white/10 bg-black/10 p-3">
                  <div className="flex items-center gap-2 font-bold">{category.category==="quran" ? <BookOpen size={17}/> : <Users size={17}/>} {category.category==="quran" ? "Qur’an" : "Hadith"}</div>
                  <p className="mt-1 text-xs leading-5 text-white/55">{category.category==="quran" ? "Sūratul-‘Ankabūt, Juz’ Tabārak to An-Nās, Tajwīd and Tafsīr." : "An-Nawawī Hadith 1–10, including detailed narrator questions."}</p>
                  {mine ? <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-300"><CheckCircle2 size={15}/> Registered · {mine.status}</div> :
                    open ? <button onClick={()=>register(event,category)} className="mt-3 rounded-lg bg-emerald-400 px-3 py-2 text-xs font-bold text-emerald-950">Register for this category</button> :
                    <div className="mt-3 text-xs text-white/40">{event.status==="registration_open" ? "Registration window is not open yet or has closed." : "Registration is currently closed."}</div>}
                </div>;
              })}
            </div>
            <div className="space-y-2 rounded-xl border border-emerald-400/20 bg-emerald-950/20 p-3">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-100"><Trophy size={16}/> Published fixtures and qualifiers</div>
              {fixtures.filter(f=>f.category_id===(event.monthly_musabaqah_categories||[]).find(c=>c.category=== "quran")?.id || f.category_id===(event.monthly_musabaqah_categories||[]).find(c=>c.category==="hadith")?.id).filter(f=>f.status==="published").length===0
                ? <p className="text-xs text-white/45">Published preliminary and final fixtures will appear here.</p>
                : fixtures.filter(f=>f.status==="published" && (event.monthly_musabaqah_categories||[]).some(c=>c.id===f.category_id)).map(f=>{const en=adminEntries.find(x=>x.id===f.entry_id);const cat=(event.monthly_musabaqah_categories||[]).find(c=>c.id===f.category_id);return <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 py-2 text-xs"><span className="text-white/75">{cat?.category==="quran"?"Qur’an":"Hadith"} · {f.stage==="final"?"Finalist":"Preliminary"} · {f.group_label||"Fixture"} · {en?.student_name||"Qualified participant"}{en?.final_rank ? ` · Rank #${en.final_rank}` : ""}</span><span className="font-semibold text-emerald-300">{f.stage==="final"?"Final":"Scheduled"}</span></div>;})}
            </div>
            {isAdmin && <div className="space-y-3 border-t border-white/10 pt-3">
              <div className="flex flex-wrap items-center gap-2"><span className="mr-auto text-xs font-bold text-white/65">Admin stage controls</span><button onClick={()=>generatePreliminaryFixtures(event)} className="rounded-lg bg-emerald-400 px-3 py-2 text-[11px] font-bold text-emerald-950">Generate preliminary fixtures</button>{stages.slice(1,7).map(stage=><button key={stage} onClick={()=>updateStage(event,stage)} disabled={event.status===stage} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] disabled:opacity-30">{stageLabel[stage]}</button>)}</div>
              {(event.monthly_musabaqah_categories || []).map(category => {
                const categoryEntries = adminEntries.filter(en=>en.category_id===category.id);
                const categoryFixtures = fixtures.filter(f=>f.category_id===category.id);
                return <div key={category.id} className="space-y-2 rounded-xl border border-white/10 bg-black/10 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">{category.category==="quran" ? "Qur’an" : "Hadith"} · Preliminary scores</strong><button onClick={()=>generateFinalFixtures(category)} className="rounded-lg bg-emerald-400 px-3 py-2 text-[11px] font-bold text-emerald-950">Generate final qualifiers</button><button onClick={()=>rankFinalists(category)} className="rounded-lg border border-amber-300/30 px-3 py-2 text-[11px] font-bold text-amber-100"><Medal size={13} className="mr-1 inline"/> Rank final results</button></div>
                  {categoryEntries.length===0 ? <p className="text-xs text-white/40">No registrations yet.</p> : categoryEntries.map(entry=><div key={entry.id} className="flex flex-wrap items-center gap-2 border-t border-white/5 py-2">
                    <div className="min-w-0 flex-1"><div className="text-xs font-semibold">{entry.student_name}</div><div className="text-[10px] text-white/45">{entry.class_name} · {entry.level_name} · {entry.status}{entry.approved_qualifier ? " · FINALIST" : ""}</div></div>
                    <input aria-label={`Preliminary score for ${entry.student_name}`} type="number" min="0" step="0.01" className="w-20 rounded-lg border border-white/15 bg-black/20 px-2 py-2 text-xs text-white" value={scoreDrafts[entry.id] ?? (entry.preliminary_score == null ? "" : String(entry.preliminary_score))} onChange={e=>setScoreDrafts(prev=>({...prev,[entry.id]:e.target.value}))} placeholder="Score"/>
                    {entry.status === "registered" && <button onClick={async()=>{const result=await supabase.from("monthly_musabaqah_entries").update({status:"approved",reviewed_by:user?.id,reviewed_at:new Date().toISOString()}).eq("id",entry.id);if(result.error)toast({title:"Approval failed",description:result.error.message,variant:"destructive"});else await load();}} className="rounded-lg border border-emerald-400/30 px-2.5 py-2 text-[11px] text-emerald-200">Approve</button>}<button onClick={()=>savePreliminaryScore(entry)} className="rounded-lg border border-white/15 px-2.5 py-2 text-[11px]">Save</button>
                  </div>)}
                  {categoryFixtures.filter(f=>f.stage==="preliminary").length>0 && <div className="space-y-1 border-t border-white/10 pt-2"><div className="text-xs font-bold text-sky-200">Class-based preliminary fixtures</div>{categoryFixtures.filter(f=>f.stage==="preliminary").map(f=>{const en=categoryEntries.find(x=>x.id===f.entry_id);return <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/65"><span>{f.group_label} · #{f.fixture_number} · {en?.student_name || "Participant"}</span>{f.status==="published"?<span className="text-emerald-300">Published</span>:<button onClick={async()=>{const x=await supabase.from("monthly_musabaqah_fixtures").update({status:"published"}).eq("id",f.id);if(x.error)toast({title:"Could not publish fixture",description:x.error.message,variant:"destructive"});else await load();}} className="rounded border border-white/15 px-2 py-1 text-[10px]">Publish</button>}</div>;})}</div>}{categoryFixtures.filter(f=>f.stage==="final").length>0 && <div className="space-y-1 border-t border-white/10 pt-2"><div className="text-xs font-bold text-emerald-200">Generated final fixtures</div>{categoryFixtures.filter(f=>f.stage==="final").map(f=>{const en=categoryEntries.find(x=>x.id===f.entry_id);return <div key={f.id} className="flex items-center justify-between text-xs text-white/65"><span>Fixture {f.fixture_number} · {en?.student_name || "Participant"} ({en?.level_name || "Level"})</span><span className="flex items-center gap-2"><span className="text-emerald-300">Qualified</span>{f.status!=="published"&&<button onClick={async()=>{const x=await supabase.from("monthly_musabaqah_fixtures").update({status:"published"}).eq("id",f.id);if(x.error)toast({title:"Could not publish finalist",description:x.error.message,variant:"destructive"});else await load();}} className="rounded border border-white/15 px-2 py-1 text-[10px]">Publish</button>}{en&&<><input aria-label={"Final score for "+en.student_name} type="number" min="0" step="0.01" className="w-16 rounded border border-white/15 bg-black/20 px-2 py-1 text-xs text-white" value={scoreDrafts[`final:${en.id}`] ?? (en.final_score==null?"":String(en.final_score))} onChange={e=>setScoreDrafts(prev=>({...prev,[`final:${en.id}`]:e.target.value}))}/><button onClick={()=>saveFinalScore(en)} className="rounded border border-white/15 px-2 py-1 text-[10px]">Save score</button></>}</span></div>;})}</div>}
                </div>;
              })}
            </div>}
          </section>)}
        <div className="flex justify-center"><button onClick={()=>void load()} className="inline-flex items-center gap-2 text-xs text-white/45"><RefreshCw size={13}/> Refresh</button></div>
      </div>
    </main>
  );
}
const input = "w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-400";
function Field({label,children}:{label:string;children:React.ReactNode}) { return <label className="grid gap-1 text-xs font-medium text-white/65">{label}{children}</label>; }
