import { useEffect, useState } from "react";
import { Plus, RefreshCw, Save, Send, BookOpen, Video, Headphones, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";

type Programme = { id: string; season: number; slug: string; title: string; title_ar: string | null; status: string; starts_on: string | null; duration_days: number };
type Day = { id: string; day_number: number; title: string; title_ar: string | null; theme?: string | null; theme_ar?: string | null; introduction?: string | null; introduction_ar?: string | null; published: boolean };
type Activity = { id: string; activity_type: string; title: string; title_ar: string | null; description: string | null; content: any; resource_url: string | null; is_published: boolean; sort_order: number };
type LiveSessionOption = { id: string; subject_id: string; topic: string | null; topic_ar: string | null; status: string | null; scheduled_at: string | null };

const inputClass = "h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-emerald-600";
const buttonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";

export default function RamadanProgrammeManager() {
  const { t, dir } = useLanguage();
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [programmeId, setProgrammeId] = useState("");
  const [days, setDays] = useState<Day[]>([]);
  const [dayId, setDayId] = useState("");
  const [activities, setActivities] = useState<Activity[]>([]);
  const [season, setSeason] = useState("1448");
  const [title, setTitle] = useState("Ramadan Live");
  const [titleAr, setTitleAr] = useState("رمضان لايف");
  const [startDate, setStartDate] = useState("2027-02-08");
  const [dayNumber, setDayNumber] = useState("1");
  const [dayTitle, setDayTitle] = useState("");
  const [dayTitleAr, setDayTitleAr] = useState("");
  const [dayTheme, setDayTheme] = useState("");
  const [dayThemeAr, setDayThemeAr] = useState("");
  const [dayIntro, setDayIntro] = useState("");
  const [dayIntroAr, setDayIntroAr] = useState("");
  const [activityContent, setActivityContent] = useState("");
  const [activityResource, setActivityResource] = useState("");
  const [liveSessions, setLiveSessions] = useState<LiveSessionOption[]>([]);
  const [selectedLiveSession, setSelectedLiveSession] = useState("");
  const [editingActivityId, setEditingActivityId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editTitleAr, setEditTitleAr] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editContentAr, setEditContentAr] = useState("");
  const [editResource, setEditResource] = useState("");
  const [activityType, setActivityType] = useState("lesson");
  const [activityTitle, setActivityTitle] = useState("");
  const [activityTitleAr, setActivityTitleAr] = useState("");
  const [activityDescription, setActivityDescription] = useState("");
  const [quizQuestion, setQuizQuestion] = useState("");
  const [quizQuestionAr, setQuizQuestionAr] = useState("");
  const [quizOptions, setQuizOptions] = useState("");
  const [quizAnswer, setQuizAnswer] = useState("1");
  const [quizExplanation, setQuizExplanation] = useState("");
  const [quizExplanationAr, setQuizExplanationAr] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const loadProgrammes = async () => {
    const { data, error } = await (supabase as any).from("ramadan_programmes").select("id,season,slug,title,title_ar,status,starts_on,duration_days").order("season", { ascending: false });
    if (error) { setMessage(error.message); return; }
    const rows = (data ?? []) as Programme[];
    setProgrammes(rows);
    if (!programmeId && rows[0]) setProgrammeId(rows[0].id);
  };

  const loadDays = async (id: string) => {
    if (!id) { setDays([]); return; }
    const { data, error } = await (supabase as any).from("ramadan_programme_days").select("id,day_number,title,title_ar,theme,theme_ar,introduction,introduction_ar,published").eq("programme_id", id).order("day_number");
    if (error) { setMessage(error.message); return; }
    const rows = (data ?? []) as Day[];
    setDays(rows);
    if (rows.length) setDayId((current) => rows.some((d) => d.id === current) ? current : rows[0].id);
    else setDayId("");
  };

  const loadActivities = async (id: string) => {
    if (!id) { setActivities([]); return; }
    const { data, error } = await (supabase as any).from("ramadan_activities").select("id,activity_type,title,title_ar,description,content,resource_url,is_published,sort_order").eq("day_id", id).order("sort_order");
    if (error) { setMessage(error.message); return; }
    setActivities((data ?? []) as Activity[]);
  };

  useEffect(() => { void loadProgrammes(); }, []);
  useEffect(() => { (async () => { const { data, error } = await (supabase as any).from("live_sessions").select("id,subject_id,topic,topic_ar,status,scheduled_at").in("status", ["scheduled", "live", "active"]).order("scheduled_at", { ascending: true }); if (!error) setLiveSessions((data || []) as LiveSessionOption[]); })(); }, []);
  useEffect(() => { void loadDays(programmeId); }, [programmeId]);
  useEffect(() => { void loadActivities(dayId); }, [dayId]);

  const createProgramme = async () => {
    setBusy(true); setMessage("");
    const year = Number(season);
    const { error } = await (supabase as any).from("ramadan_programmes").insert({
      season: year, slug: `ramadan-${year}`, title, title_ar: titleAr, starts_on: startDate || null, duration_days: 30, status: "draft",
    });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setMessage(t("Draft programme created.", "تم إنشاء البرنامج كمسودة."));
    await loadProgrammes();
  };

  const createDay = async () => {
    if (!programmeId || !dayTitle.trim()) return;
    setBusy(true); setMessage("");
    const { error } = await (supabase as any).from("ramadan_programme_days").upsert({
      programme_id: programmeId, day_number: Number(dayNumber), title: dayTitle.trim(), title_ar: dayTitleAr.trim() || null, theme: dayTheme.trim() || null, theme_ar: dayThemeAr.trim() || null, introduction: dayIntro.trim() || null, introduction_ar: dayIntroAr.trim() || null,
    }, { onConflict: "programme_id,day_number" });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setDayTitle(""); setDayTitleAr(""); setDayTheme(""); setDayThemeAr(""); setDayIntro(""); setDayIntroAr("");
    setMessage(t("Day saved.", "تم حفظ اليوم."));
    await loadDays(programmeId);
  };

  const createThirtyDayStructure = async () => {
    if (!programmeId) return;
    setBusy(true); setMessage("");
    const existing = new Set(days.map((day) => day.day_number));
    const rows = Array.from({ length: 30 }, (_, index) => index + 1)
      .filter((number) => !existing.has(number))
      .map((number) => ({ programme_id: programmeId, day_number: number, title: `Day ${number}`, title_ar: `اليوم ${number}`, published: false }));
    if (!rows.length) { setBusy(false); setMessage(t("All 30 day placeholders already exist.", "الأيام الثلاثون موجودة بالفعل.")); return; }
    const { error } = await (supabase as any).from("ramadan_programme_days").insert(rows);
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setMessage(t("Created missing day placeholders as drafts. Add verified content before publishing.", "تم إنشاء الأيام الناقصة كمسودات. أضف المحتوى الموثق قبل النشر."));
    await loadDays(programmeId);
  };

  const createActivity = async () => {
    if (!dayId || !activityTitle.trim()) return;
    setBusy(true); setMessage("");
    const { error } = await (supabase as any).from("ramadan_activities").insert({
      day_id: dayId, activity_type: activityType, title: activityTitle.trim(), title_ar: activityTitleAr.trim() || null,
      description: activityDescription.trim() || null, content: activityType === "live" ? { live_session_id: selectedLiveSession || null } : (activityContent.trim() ? { body: activityContent.trim() } : {}), resource_url: activityResource.trim() || null, sort_order: activities.length, is_published: false,
    });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setActivityTitle(""); setActivityTitleAr(""); setActivityDescription(""); setActivityContent(""); setActivityResource(""); setSelectedLiveSession("");
    setMessage(t("Activity added as a draft.", "أُضيف النشاط كمسودة."));
    await loadActivities(dayId);
  };

  const createQuizQuestion = async (activityId: string) => {
    const options = quizOptions.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    const answerIndex = Number(quizAnswer) - 1;
    if (!quizQuestion.trim() || options.length < 2 || answerIndex < 0 || answerIndex >= options.length) {
      setMessage(t("Enter a question, at least two options (one per line), and a valid correct option number.", "أدخل السؤال وخيارين على الأقل (كل خيار في سطر) ورقم الإجابة الصحيحة."));
      return;
    }
    setBusy(true); setMessage("");
    const { error } = await (supabase as any).from("ramadan_quiz_questions").insert({
      activity_id: activityId, question: quizQuestion.trim(), question_ar: quizQuestionAr.trim() || null,
      options, answer_key: options[answerIndex], explanation: quizExplanation.trim() || null,
      explanation_ar: quizExplanationAr.trim() || null,
    });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setQuizQuestion(""); setQuizQuestionAr(""); setQuizOptions(""); setQuizAnswer("1");
    setQuizExplanation(""); setQuizExplanationAr("");
    setMessage(t("Quiz question saved. The answer key stays private and is graded on the server.", "تم حفظ السؤال. تبقى الإجابة الصحيحة سرية ويجري التصحيح على الخادم."));
  };

  const beginEditActivity = (activity: Activity) => {
    setEditingActivityId(activity.id);
    setEditTitle(activity.title);
    setEditTitleAr(activity.title_ar || "");
    setEditDescription(activity.description || "");
    setEditContent(activity.content?.body || "");
    setEditContentAr(activity.content?.body_ar || "");
    setEditResource(activity.resource_url || "");
  };

  const saveActivityEdits = async () => {
    if (!editingActivityId || !editTitle.trim()) return;
    setBusy(true); setMessage("");
    const { error } = await (supabase as any).from("ramadan_activities").update({
      title: editTitle.trim(), title_ar: editTitleAr.trim() || null,
      description: editDescription.trim() || null,
      content: { body: editContent.trim(), body_ar: editContentAr.trim() },
      resource_url: editResource.trim() || null,
    }).eq("id", editingActivityId);
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setEditingActivityId("");
    setMessage(t("Activity changes saved.", "تم حفظ تعديلات النشاط."));
    await loadActivities(dayId);
  };

  const toggleDay = async (day: Day) => {
    const { error } = await (supabase as any).from("ramadan_programme_days").update({ published: !day.published }).eq("id", day.id);
    if (error) setMessage(error.message); else await loadDays(programmeId);
  };
  const toggleActivity = async (activity: Activity) => {
    const { error } = await (supabase as any).from("ramadan_activities").update({ is_published: !activity.is_published }).eq("id", activity.id);
    if (error) setMessage(error.message); else await loadActivities(dayId);
  };
  const publishProgramme = async () => {
    if (!programmeId) return;
    setBusy(true);
    const { error } = await (supabase as any).from("ramadan_programmes").update({ status: "published" }).eq("id", programmeId);
    setBusy(false);
    if (error) setMessage(error.message); else { setMessage(t("Programme published in the database. Public app access remains gated until QA approval.", "نُشر البرنامج في قاعدة البيانات، لكن الوصول العام للتطبيق يبقى مغلقًا حتى اعتماد الاختبار.")); await loadProgrammes(); }
  };

  const selected = programmes.find((p) => p.id === programmeId);
  return (
    <section dir={dir} className="mx-auto max-w-3xl space-y-4 px-4 py-5">
      <header className="flex items-center justify-between gap-3">
        <div><h2 className="text-xl font-black text-gray-900">{t("Ramadan Programme Manager", "إدارة برنامج رمضان")}</h2>
          <p className="mt-1 text-xs text-gray-500">{t("Create and prepare bilingual programme content. New content starts as draft.", "أنشئ محتوى البرنامج باللغتين. يبدأ المحتوى الجديد كمسودة.")}</p></div>
        <button className="rounded-xl border p-2" onClick={() => void loadProgrammes()} aria-label="Refresh"><RefreshCw size={17}/></button>
      </header>

      <div className="rounded-2xl border bg-white p-4 shadow-sm space-y-3">
        <h3 className="font-bold text-gray-900">{t("Create a season", "إنشاء موسم")}</h3>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-gray-600">{t("Hijri year", "السنة الهجرية")}<input className={inputClass} value={season} onChange={(e) => setSeason(e.target.value)} inputMode="numeric"/></label>
          <label className="text-xs font-semibold text-gray-600">{t("Start date (estimate)", "تاريخ البداية (تقديري)")}<input className={inputClass} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}/></label>
          <label className="text-xs font-semibold text-gray-600">{t("Programme title", "عنوان البرنامج")}<input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)}/></label>
          <label className="text-xs font-semibold text-gray-600">{t("Arabic title", "العنوان العربي")}<input className={inputClass} value={titleAr} onChange={(e) => setTitleAr(e.target.value)}/></label>
        </div>
        <button className={buttonClass} onClick={() => void createProgramme()} disabled={busy || !season || !title.trim()}><Plus size={16}/>{t("Create draft season", "إنشاء موسم كمسودة")}</button>
      </div>

      <div className="rounded-2xl border bg-white p-4 shadow-sm space-y-3">
        <h3 className="font-bold text-gray-900">{t("Manage content", "إدارة المحتوى")}</h3>
        <select className={inputClass} value={programmeId} onChange={(e) => setProgrammeId(e.target.value)}>
          <option value="">{t("Select a season", "اختر الموسم")}</option>
          {programmes.map((p) => <option key={p.id} value={p.id}>{p.title} · {p.season} · {p.status}</option>)}
        </select>
        {selected && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
          <span>{selected.duration_days} {t("days", "يومًا")} · {selected.starts_on || t("Date not set", "لم يحدد التاريخ")}</span>
          <button className={buttonClass} disabled={busy || selected.status === "published"} onClick={() => void publishProgramme()}><Send size={15}/>{t("Publish season", "نشر الموسم")}</button>
        </div>}
      </div>

      {selected && <div className="rounded-2xl border bg-white p-4 shadow-sm space-y-3">
        <h3 className="font-bold text-gray-900">{t("Daily content", "المحتوى اليومي")}</h3>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-gray-600">{t("Day number", "رقم اليوم")}<input className={inputClass} type="number" min="1" max="31" value={dayNumber} onChange={(e) => setDayNumber(e.target.value)}/></label>
          <label className="text-xs font-semibold text-gray-600">{t("Day title", "عنوان اليوم")}<input className={inputClass} value={dayTitle} onChange={(e) => setDayTitle(e.target.value)}/></label>
          <label className="col-span-2 text-xs font-semibold text-gray-600">{t("Arabic day title", "عنوان اليوم بالعربية")}<input className={inputClass} value={dayTitleAr} onChange={(e) => setDayTitleAr(e.target.value)}/></label>
          <input className={inputClass} placeholder={t("Theme (optional)", "المحور (اختياري)")} value={dayTheme} onChange={(e) => setDayTheme(e.target.value)}/>
          <input className={inputClass} placeholder={t("Arabic theme (optional)", "المحور بالعربية (اختياري)")} value={dayThemeAr} onChange={(e) => setDayThemeAr(e.target.value)}/>
          <textarea className="col-span-2 min-h-20 rounded-xl border border-gray-200 p-3 text-sm" placeholder={t("Day introduction (optional)", "مقدمة اليوم (اختياري)")} value={dayIntro} onChange={(e) => setDayIntro(e.target.value)}/>
          <textarea className="col-span-2 min-h-20 rounded-xl border border-gray-200 p-3 text-sm" placeholder={t("Arabic introduction (optional)", "مقدمة اليوم بالعربية (اختياري)")} value={dayIntroAr} onChange={(e) => setDayIntroAr(e.target.value)}/>
        </div>
        <button className={buttonClass} onClick={() => void createDay()} disabled={busy || !dayTitle.trim()}><Save size={15}/>{t("Save day", "حفظ اليوم")}</button>
        <button className="min-h-10 w-full rounded-xl border border-emerald-800 px-4 py-2 text-sm font-bold text-emerald-900 disabled:opacity-50" onClick={() => void createThirtyDayStructure()} disabled={busy}>{t("Create missing 30-day structure", "إنشاء الأيام الثلاثين الناقصة")}</button>
        <div className="space-y-2">
          {days.map((d) => <button key={d.id} onClick={() => { setDayId(d.id); setDayNumber(String(d.day_number)); setDayTitle(d.title); setDayTitleAr(d.title_ar || ""); setDayTheme(d.theme || ""); setDayThemeAr(d.theme_ar || ""); setDayIntro(d.introduction || ""); setDayIntroAr(d.introduction_ar || ""); }} className={`flex w-full items-center justify-between rounded-xl border p-3 text-start ${dayId === d.id ? "border-emerald-700 bg-emerald-50" : "border-gray-100"}`}>
            <span className="text-sm font-semibold">{t("Day", "اليوم")} {d.day_number}: {d.title}</span><span className="text-xs text-gray-500">{d.published ? t("Published", "منشور") : t("Draft", "مسودة")}</span>
          </button>)}
        </div>
        {dayId && <div className="space-y-3 border-t pt-3">
          <div className="flex items-center justify-between gap-2"><h4 className="font-bold">{t("Activities for selected day", "أنشطة اليوم المحدد")}</h4><span className="text-xs text-gray-500">{activities.length}</span></div>
          <div className="grid grid-cols-2 gap-2">
            <select className={inputClass} value={activityType} onChange={(e) => setActivityType(e.target.value)}>
              <option value="lesson">{t("Lesson", "درس")}</option><option value="quran">{t("Qur'an", "القرآن")}</option><option value="audio">{t("Audio", "صوت")}</option><option value="video">{t("Video", "فيديو")}</option><option value="live">{t("Live session", "لقاء مباشر")}</option><option value="quiz">{t("Quiz", "اختبار")}</option><option value="challenge">{t("Challenge", "تحدٍّ")}</option><option value="reflection">{t("Reflection", "تأمل")}</option><option value="resource">{t("Resource", "مورد")}</option>
            </select>
            <input className={inputClass} placeholder={t("Activity title", "عنوان النشاط")} value={activityTitle} onChange={(e) => setActivityTitle(e.target.value)}/>
            <input className={inputClass} placeholder={t("Arabic title", "العنوان العربي")} value={activityTitleAr} onChange={(e) => setActivityTitleAr(e.target.value)}/>
            <input className={inputClass} placeholder={t("Short description", "وصف مختصر")} value={activityDescription} onChange={(e) => setActivityDescription(e.target.value)}/>
            <textarea className="col-span-2 min-h-24 rounded-xl border border-gray-200 p-3 text-sm" placeholder={t("Lesson/content text (optional)", "نص الدرس أو المحتوى (اختياري)")} value={activityContent} onChange={(e) => setActivityContent(e.target.value)}/>
            <input className={inputClass + " col-span-2"} placeholder={t("Resource URL (optional)", "رابط المورد (اختياري)")} value={activityResource} onChange={(e) => setActivityResource(e.target.value)}/>
          </div>
          {activityType === "live" && <select className={inputClass} value={selectedLiveSession} onChange={(e) => setSelectedLiveSession(e.target.value)}><option value="">{t("Select an existing LiveClass session", "اختر حصة مباشرة موجودة")}</option>{liveSessions.map((session) => <option key={session.id} value={session.id}>{session.topic || session.topic_ar || session.id.slice(0, 8)} · {session.status || "scheduled"}{session.scheduled_at ? ` · ${new Date(session.scheduled_at).toLocaleString()}` : ""}</option>)}</select>}
          <button className={buttonClass} onClick={() => void createActivity()} disabled={busy || !activityTitle.trim() || (activityType === "live" && !selectedLiveSession)}><Plus size={15}/>{t("Add activity", "إضافة نشاط")}</button>
          {activities.filter((a) => a.activity_type === "quiz").map((a) => <div key={a.id} className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
            <h5 className="text-sm font-bold text-gray-900">{t("Add questions · ", "إضافة أسئلة · ")}{a.title}</h5>
            <input className={inputClass} placeholder={t("Question", "السؤال")} value={quizQuestion} onChange={(e) => setQuizQuestion(e.target.value)}/>
            <input className={inputClass} placeholder={t("Arabic question", "السؤال بالعربية")} value={quizQuestionAr} onChange={(e) => setQuizQuestionAr(e.target.value)}/>
            <textarea className="min-h-24 w-full rounded-xl border border-gray-200 p-3 text-sm" placeholder={t("Options — one per line", "الخيارات — كل خيار في سطر")} value={quizOptions} onChange={(e) => setQuizOptions(e.target.value)}/>
            <input className={inputClass} type="number" min="1" placeholder={t("Correct option number", "رقم الخيار الصحيح")} value={quizAnswer} onChange={(e) => setQuizAnswer(e.target.value)}/>
            <input className={inputClass} placeholder={t("Explanation (optional)", "التوضيح (اختياري)")} value={quizExplanation} onChange={(e) => setQuizExplanation(e.target.value)}/>
            <input className={inputClass} placeholder={t("Arabic explanation (optional)", "التوضيح بالعربية (اختياري)")} value={quizExplanationAr} onChange={(e) => setQuizExplanationAr(e.target.value)}/>
            <button className={buttonClass} disabled={busy || !quizQuestion.trim()} onClick={() => void createQuizQuestion(a.id)}><Plus size={15}/>{t("Save quiz question", "حفظ سؤال الاختبار")}</button>
          </div>)}
          {editingActivityId && <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
            <h5 className="font-bold text-sm">{t("Edit activity", "تعديل النشاط")}</h5>
            <input className={inputClass} placeholder={t("Title", "العنوان")} value={editTitle} onChange={(e) => setEditTitle(e.target.value)}/>
            <input className={inputClass} placeholder={t("Arabic title", "العنوان بالعربية")} value={editTitleAr} onChange={(e) => setEditTitleAr(e.target.value)}/>
            <textarea className="min-h-16 w-full rounded-xl border border-gray-200 p-3 text-sm" placeholder={t("Description", "الوصف")} value={editDescription} onChange={(e) => setEditDescription(e.target.value)}/>
            <textarea className="min-h-24 w-full rounded-xl border border-gray-200 p-3 text-sm" placeholder={t("English lesson content", "محتوى الدرس بالإنجليزية")} value={editContent} onChange={(e) => setEditContent(e.target.value)}/>
            <textarea dir="rtl" className="min-h-24 w-full rounded-xl border border-gray-200 p-3 text-sm" placeholder={t("Arabic lesson content", "محتوى الدرس بالعربية")} value={editContentAr} onChange={(e) => setEditContentAr(e.target.value)}/>
            <input className={inputClass} placeholder={t("Resource URL", "رابط المورد")} value={editResource} onChange={(e) => setEditResource(e.target.value)}/>
            <div className="flex gap-2"><button className={buttonClass} disabled={busy || !editTitle.trim()} onClick={() => void saveActivityEdits()}><Save size={15}/>{t("Save changes", "حفظ التعديلات")}</button><button className="rounded-xl border px-4 text-sm" onClick={() => setEditingActivityId("")}>{t("Cancel", "إلغاء")}</button></div>
          </div>}
          {activities.map((a) => <div key={a.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
            <div className="flex min-w-0 items-center gap-2">{a.activity_type === "video" ? <Video size={16}/> : a.activity_type === "audio" ? <Headphones size={16}/> : <BookOpen size={16}/>}<span className="truncate text-sm font-medium">{a.title}</span></div>
            <div className="flex shrink-0 gap-1"><button className="rounded-lg border px-3 py-1.5 text-xs font-bold" onClick={() => beginEditActivity(a)}>{t("Edit", "تعديل")}</button><button className="rounded-lg border px-3 py-1.5 text-xs font-bold" onClick={() => void toggleActivity(a)}>{a.is_published ? t("Unpublish", "إلغاء النشر") : t("Publish", "نشر")}</button></div>
          </div>)}
          {days.find((d) => d.id === dayId) && <button className="w-full rounded-xl border border-emerald-700 py-2.5 text-sm font-bold text-emerald-800" onClick={() => void toggleDay(days.find((d) => d.id === dayId)!)}>{days.find((d) => d.id === dayId)?.published ? t("Unpublish this day", "إلغاء نشر هذا اليوم") : t("Publish this day", "نشر هذا اليوم")}</button>}
        </div>}
      </div>}
      {message && <p role="status" className="rounded-xl bg-gray-50 p-3 text-sm text-gray-700">{message}</p>}
      <p className="text-xs leading-relaxed text-gray-500">{t("Publishing content here does not open the public Ramadan page. The public release switch remains controlled separately after testing.", "نشر المحتوى هنا لا يفتح صفحة رمضان للعامة. يبقى فتح الصفحة خاضعًا لإعداد منفصل بعد الاختبار.")}</p>
    </section>
  );
}
