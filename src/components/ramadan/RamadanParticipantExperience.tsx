import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, CalendarDays, CheckCircle2, Circle, Clock3, Headphones, PlayCircle, Sparkles, Trophy, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";

type Programme = { id: string; season: number; title: string; title_ar: string | null; description: string | null; description_ar: string | null; starts_on: string | null; duration_days: number };
type Day = { id: string; day_number: number; title: string; title_ar: string | null; theme: string | null; theme_ar: string | null; introduction: string | null; introduction_ar: string | null };
type Activity = { id: string; activity_type: string; title: string; title_ar: string | null; description: string | null; description_ar: string | null; content: Record<string, unknown>; resource_url: string | null; sort_order: number; is_required: boolean };
type Completion = { activity_id: string };

const card = "rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm";
const iconFor = (type: string) => type === "audio" ? Headphones : type === "video" || type === "live" ? PlayCircle : type === "quiz" ? Trophy : type === "challenge" ? Sparkles : BookOpen;


type QuizQuestion = { question_id: string; question: string; question_ar: string | null; options: string[]; sort_order: number };
function RamadanQuiz({ activityId }: { activityId: string }) {
  const { t, dir } = useLanguage();
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    (supabase as any).rpc("get_ramadan_quiz_questions", { p_activity_id: activityId })
      .then(({ data, error }: any) => {
        if (!active) return;
        if (error) setError(error.message);
        else setQuestions((data ?? []) as QuizQuestion[]);
      });
    return () => { active = false; };
  }, [activityId]);
  const submit = async () => {
    setBusy(true); setError("");
    const { data, error } = await (supabase as any).rpc("submit_ramadan_quiz", { p_activity_id: activityId, p_answers: answers });
    setBusy(false);
    if (error) { setError(error.message); return; }
    setResult(data);
  };
  if (!questions.length) return <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{error || t("Quiz questions are being prepared.", "يجري إعداد أسئلة الاختبار.")}</p>;
  return <div dir={dir} className="mt-3 space-y-3 rounded-xl bg-amber-50/70 p-3">
    {questions.map((q, index) => <fieldset key={q.question_id} className="space-y-2">
      <legend className="text-sm font-bold text-gray-900">{index + 1}. {t(q.question, q.question_ar || q.question)}</legend>
      {q.options.map((option) => <label key={option} className="flex min-h-10 items-center gap-2 rounded-lg border border-amber-100 bg-white px-3 text-sm">
        <input type="radio" name={q.question_id} value={option} disabled={!!result} checked={answers[q.question_id] === option} onChange={() => setAnswers((prev) => ({ ...prev, [q.question_id]: option }))}/>
        <span>{option}</span>
      </label>)}
      {result?.feedback?.find((f: any) => f.question_id === q.question_id)?.explanation && <p className="text-xs text-gray-600">{result.feedback.find((f: any) => f.question_id === q.question_id).explanation}</p>}
    </fieldset>)}
    {result ? <p className="rounded-lg bg-emerald-100 p-3 text-sm font-black text-emerald-900">{t("Your score", "نتيجتك")}: {result.score}/{result.total}</p>
      : <button className="min-h-10 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white disabled:opacity-50" disabled={busy || Object.keys(answers).length !== questions.length} onClick={() => void submit()}>{busy ? t("Submitting…", "جارٍ الإرسال…") : t("Submit answers", "إرسال الإجابات")}</button>}
    {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
  </div>;
}

export default function RamadanParticipantExperience() {
  const { user } = useAuth();
  const { t, dir } = useLanguage();
  const [programme, setProgramme] = useState<Programme | null>(null);
  const [days, setDays] = useState<Day[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const [linkedLiveSessions, setLinkedLiveSessions] = useState<Record<string, { subject_id: string; status: string | null }>>({});
  const [activeDay, setActiveDay] = useState<string>(() => localStorage.getItem("tahleem:ramadan:participant:day") || "");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true); setError("");
    try {
      const { data: p, error: pe } = await (supabase as any).from("ramadan_programmes")
        .select("id,season,title,title_ar,description,description_ar,starts_on,duration_days")
        .eq("status", "published").order("season", { ascending: false }).limit(1).maybeSingle();
      if (pe) throw pe;
      if (!p) { setProgramme(null); setDays([]); setActivities([]); setLoading(false); return; }
      setProgramme(p as Programme);
      const { data: ds, error: de } = await (supabase as any).from("ramadan_programme_days")
        .select("id,day_number,title,title_ar,theme,theme_ar,introduction,introduction_ar")
        .eq("programme_id", p.id).eq("published", true).order("day_number");
      if (de) throw de;
      const dayRows = (ds ?? []) as Day[];
      setDays(dayRows);
      setActiveDay((current) => dayRows.some((d) => d.id === current) ? current : dayRows[0]?.id ?? "");
      if (!dayRows.length) { setActivities([]); setCompleted(new Set()); setLoading(false); return; }
      const ids = dayRows.map((d) => d.id);
      const { data: acts, error: ae } = await (supabase as any).from("ramadan_activities")
        .select("id,day_id,activity_type,title,title_ar,description,description_ar,content,resource_url,sort_order,is_required")
        .in("day_id", ids).eq("is_published", true).order("sort_order");
      if (ae) throw ae;
      setActivities((acts ?? []) as Activity[]);
      const liveIds = (acts ?? []).filter((a: any) => a.activity_type === "live" && a.content?.live_session_id).map((a: any) => a.content.live_session_id);
      if (liveIds.length) {
        const { data: sessions, error: liveError } = await (supabase as any).from("live_sessions").select("id,subject_id,status").in("id", liveIds);
        if (liveError) throw liveError;
        const sessionMap: Record<string, { subject_id: string; status: string | null }> = {};
        (sessions || []).forEach((session: any) => { sessionMap[session.id] = { subject_id: session.subject_id, status: session.status }; });
        setLinkedLiveSessions(sessionMap);
      } else setLinkedLiveSessions({});
      if (user?.id) {
        const { error: je } = await (supabase as any).from("ramadan_participants")
          .upsert({ programme_id: p.id, user_id: user.id }, { onConflict: "programme_id,user_id", ignoreDuplicates: true });
        if (je) throw je;
        const { data: cs, error: ce } = await (supabase as any).from("ramadan_activity_completions")
          .select("activity_id").eq("user_id", user.id).in("activity_id", (acts ?? []).map((a: Activity) => a.id));
        if (ce) throw ce;
        setCompleted(new Set((cs ?? []).map((c: Completion) => c.activity_id)));
      } else setCompleted(new Set());
    } catch (e: any) { setError(e?.message || t("Unable to load the Ramadan programme.", "تعذر تحميل برنامج رمضان.")); }
    finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, [user?.id]);
  useEffect(() => { if (activeDay) localStorage.setItem("tahleem:ramadan:participant:day", activeDay); }, [activeDay]);

  const selectedDay = days.find((d) => d.id === activeDay);
  const dayActivities = useMemo(() => activities.filter((a: any) => a.day_id === activeDay), [activities, activeDay]);
  const completedCount = completed.size;
  const progress = activities.length ? Math.round(completedCount / activities.length * 100) : 0;

  const markComplete = async (activity: Activity) => {
    if (!user?.id) { setError(t("Sign in to save your progress. You can still browse the programme.", "سجّل الدخول لحفظ تقدمك. يمكنك تصفح البرنامج دون تسجيل الدخول.")); return; }
    setBusyId(activity.id); setError("");
    const exists = completed.has(activity.id);
    const result = exists
      ? await (supabase as any).from("ramadan_activity_completions").delete().eq("activity_id", activity.id).eq("user_id", user.id)
      : await (supabase as any).from("ramadan_activity_completions").upsert({ activity_id: activity.id, user_id: user.id }, { onConflict: "activity_id,user_id" });
    setBusyId("");
    if (result.error) { setError(result.error.message); return; }
    setCompleted((prev) => { const next = new Set(prev); exists ? next.delete(activity.id) : next.add(activity.id); return next; });
  };

  if (loading) return <div className="mx-auto max-w-3xl p-6 text-center text-sm text-gray-500">{t("Loading Ramadan Live…", "جارٍ تحميل رمضان لايف…")}</div>;
  if (!programme) return <div dir={dir} className="mx-auto max-w-xl p-6"><div className={card + " text-center"}><CalendarDays className="mx-auto mb-3 text-emerald-800" size={32}/><h2 className="text-xl font-black">{t("Ramadan Live", "رمضان لايف")}</h2><p className="mt-2 text-sm text-gray-600">{t("The programme is being prepared. Please check again soon.", "يجري إعداد البرنامج. يرجى العودة قريبًا.")}</p></div></div>;

  return <main dir={dir} className="mx-auto max-w-3xl space-y-4 px-3 py-4 pb-24 sm:px-5">
    <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-800 p-5 text-white shadow-md">
      <div className="flex items-center justify-between gap-3"><span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold tracking-wide">{t("RAMADAN LIVE", "رمضان لايف")} · {programme.season}</span><Sparkles className="text-amber-300" size={22}/></div>
      <h1 className="mt-4 text-3xl font-black">{t(programme.title, programme.title_ar || programme.title)}</h1>
      {(programme.description || programme.description_ar) && <p className="mt-2 max-w-xl text-sm leading-6 text-emerald-50/90">{t(programme.description || "", programme.description_ar || programme.description || "")}</p>}
      <div className="mt-5 rounded-2xl bg-black/15 p-3">
        <div className="flex items-center justify-between text-xs"><span>{t("Your programme progress", "تقدمك في البرنامج")}</span><strong>{progress}%</strong></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-amber-300 transition-all" style={{ width: progress + "%" }}/></div>
        <p className="mt-2 text-[11px] text-emerald-100/80">{user ? t("Progress is saved to your account.", "يُحفظ تقدمك في حسابك.") : t("Browsing as a guest · sign in to save progress.", "تتصفح كزائر · سجّل الدخول لحفظ تقدمك.")}</p>
      </div>
      <Link to="/student/musabaqah/general" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-300 px-4 text-sm font-extrabold text-emerald-950 shadow-sm">
        <Trophy size={16} /> {t("Explore Ramadan competitions", "استكشف مسابقات رمضان")}
      </Link>
    </section>

    <section className={card}>
      <div className="flex items-center gap-2"><Trophy size={18} className="text-amber-600"/><h2 className="font-black text-gray-900">{t("Learning milestones", "إنجازات التعلم")}</h2></div>
      <p className="mt-1 text-xs text-gray-500">{t("Recognition is based only on completed learning activities, never private worship or journal entries.", "تعتمد الإنجازات على الأنشطة التعليمية المكتملة فقط، ولا تشمل العبادات الخاصة أو اليوميات.")}</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[{n:1,en:"First Step",ar:"الخطوة الأولى"},{n:5,en:"Curious Learner",ar:"متعلم محب للمعرفة"},{n:10,en:"Knowledge Builder",ar:"باني المعرفة"},{n:20,en:"Dedicated Learner",ar:"متعلم مجتهد"}].map((milestone) => {
          const earned = completedCount >= milestone.n;
          return <div key={milestone.n} className={`rounded-xl border p-3 text-center ${earned ? "border-amber-300 bg-amber-50" : "border-gray-100 bg-gray-50 opacity-70"}`}>
            <Trophy size={18} className={`mx-auto mb-1 ${earned ? "text-amber-600" : "text-gray-400"}`}/>
            <p className="text-xs font-black text-gray-800">{t(milestone.en, milestone.ar)}</p>
            <p className="mt-1 text-[10px] text-gray-500">{completedCount}/{milestone.n} {t("activities", "أنشطة")}</p>
          </div>;
        })}
      </div>
    </section>
    {!user && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><p>{t("You can explore all published lessons without an account. Sign in when you want your progress saved across devices.", "يمكنك استكشاف الدروس المنشورة دون حساب. سجّل الدخول عندما تريد حفظ تقدمك ومزامنته بين أجهزتك.")}</p><div className="mt-3 flex flex-wrap gap-2"><Link to="/login" className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-bold text-white">{t("Sign in", "تسجيل الدخول")}</Link><Link to="/register" className="rounded-lg border border-emerald-800 px-4 py-2 text-xs font-bold text-emerald-900">{t("Create account", "إنشاء حساب")}</Link></div></div>}
    <section className={card}>
      <div className="mb-3 flex items-center justify-between"><h2 className="font-black text-gray-900">{t("Your 30-day journey", "رحلتك خلال ٣٠ يومًا")}</h2><span className="text-xs text-gray-500">{days.length} {t("days ready", "أيام جاهزة")}</span></div>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
        {days.map((d) => {
          const count = activities.filter((a: any) => a.day_id === d.id && completed.has(a.id)).length;
          const total = activities.filter((a: any) => a.day_id === d.id).length;
          const active = activeDay === d.id;
          return <button key={d.id} onClick={() => setActiveDay(d.id)} className={`min-h-[58px] rounded-xl border p-2 text-center transition ${active ? "border-emerald-800 bg-emerald-800 text-white" : "border-gray-200 bg-gray-50 text-gray-800"}`}>
            <span className="block text-[10px] opacity-75">{t("DAY", "يوم")}</span><strong className="text-lg">{d.day_number}</strong><span className="block text-[9px]">{total ? count + "/" + total : "—"}</span>
          </button>;
        })}
      </div>
    </section>

    {selectedDay && <section className={card}>
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wider text-emerald-800">{t("Day", "اليوم")} {selectedDay.day_number}</p><h2 className="mt-1 text-xl font-black text-gray-900">{t(selectedDay.title, selectedDay.title_ar || selectedDay.title)}</h2>{(selectedDay.theme || selectedDay.theme_ar) && <p className="mt-1 text-sm font-semibold text-amber-700">{t(selectedDay.theme || "", selectedDay.theme_ar || selectedDay.theme || "")}</p>}</div><span className="rounded-xl bg-emerald-50 p-2 text-emerald-800"><BookOpen size={21}/></span></div>
      {(selectedDay.introduction || selectedDay.introduction_ar) && <p className="mt-3 text-sm leading-6 text-gray-600">{t(selectedDay.introduction || "", selectedDay.introduction_ar || selectedDay.introduction || "")}</p>}
      <div className="mt-4 space-y-3">
        {dayActivities.map((a) => { const Icon = iconFor(a.activity_type); const done = completed.has(a.id); return <article key={a.id} className="rounded-2xl border border-gray-100 p-3">
          <div className="flex items-start gap-3"><span className="rounded-xl bg-emerald-50 p-2 text-emerald-800"><Icon size={19}/></span><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><h3 className="font-bold text-gray-900">{t(a.title, a.title_ar || a.title)}</h3>{a.is_required && <span className="shrink-0 text-[10px] font-bold text-amber-700">{t("CORE", "أساسي")}</span>}</div>{(a.description || a.description_ar) && <p className="mt-1 text-sm leading-5 text-gray-600">{t(a.description || "", a.description_ar || a.description || "")}</p>}
          {a.activity_type === "quiz" && <RamadanQuiz activityId={a.id}/>}
          {a.activity_type === "live" && a.content?.live_session_id && linkedLiveSessions[a.content.live_session_id] && <Link to={`/student/live-classes?subject=${linkedLiveSessions[a.content.live_session_id].subject_id}&autoJoin=true`} className="mt-2 inline-flex min-h-10 items-center rounded-xl bg-rose-700 px-3 text-sm font-bold text-white">{t("Join Ramadan LiveClass", "انضم إلى مجلس رمضان المباشر")}</Link>}
          {a.resource_url && <a href={a.resource_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-sm font-bold text-emerald-800 underline">{t("Open resource", "افتح المورد")}</a>}
          {a.content?.body && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-700">{String(a.content.body)}</p>}
          {a.content?.body_ar && <p dir="rtl" className="mt-2 whitespace-pre-wrap text-sm leading-7 text-gray-700">{String(a.content.body_ar)}</p>}
          <button onClick={() => void markComplete(a)} disabled={busyId === a.id} className={`mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs font-bold ${done ? "bg-emerald-100 text-emerald-900" : "bg-gray-100 text-gray-700"}`}>{done ? <CheckCircle2 size={16}/> : <Circle size={16}/>} {done ? t("Completed · undo", "مكتمل · تراجع") : t("Mark complete", "تحديد كمكتمل")}</button>
          </div></div>
        </article>; })}
        {!dayActivities.length && <p className="rounded-xl bg-gray-50 p-4 text-center text-sm text-gray-500">{t("Activities for this day are being prepared.", "يجري إعداد أنشطة هذا اليوم.")}</p>}
      </div>
    </section>}
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    <p className="text-center text-[11px] text-gray-400">{t("Your private worship and reflections are never displayed on public leaderboards.", "عباداتك الخاصة وتأملاتك لا تظهر في لوحات الترتيب العامة.")}</p>
  </main>;
}
