import { useEffect, useState } from "react";
import { Plus, RefreshCw, Save, Send, BookOpen, Video, Headphones, CalendarDays, Pencil, Radio, HelpCircle } from "lucide-react";
import { Hero, Panel, Field, StatusPill, Notice, inputCls, areaCls, btnPrimary, btnGhost, C } from "./ui";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";

type Programme = { id: string; season: number; slug: string; title: string; title_ar: string | null; status: string; starts_on: string | null; duration_days: number };
type Day = { id: string; day_number: number; title: string; title_ar: string | null; theme?: string | null; theme_ar?: string | null; introduction?: string | null; introduction_ar?: string | null; published: boolean };
type Activity = { id: string; activity_type: string; title: string; title_ar: string | null; description: string | null; content: any; resource_url: string | null; is_published: boolean; sort_order: number };
type LiveSessionOption = { id: string; subject_id: string; topic: string | null; topic_ar: string | null; status: string | null; scheduled_at: string | null };

const inputClass = inputCls;
const buttonClass = btnPrimary;

export default function RamadanProgrammeManager() {
  const { t, dir } = useLanguage();
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [programmeId, setProgrammeId] = useState(() => localStorage.getItem("tahleem:ramadan:admin:programme") || "");
  const [days, setDays] = useState<Day[]>([]);
  const [dayId, setDayId] = useState(() => localStorage.getItem("tahleem:ramadan:admin:day") || "");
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
  useEffect(() => { if (programmeId) localStorage.setItem("tahleem:ramadan:admin:programme", programmeId); }, [programmeId]);
  useEffect(() => { if (dayId) localStorage.setItem("tahleem:ramadan:admin:day", dayId); }, [dayId]);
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
  const curDay = days.find((d) => d.id === dayId);
  const ActIcon = ({ type }: { type: string }) => type === "video" ? <Video size={17} /> : type === "audio" ? <Headphones size={17} /> : type === "live" ? <Radio size={17} /> : type === "quiz" ? <HelpCircle size={17} /> : <BookOpen size={17} />;
  const pickDay = (d: Day) => { setDayId(d.id); setDayNumber(String(d.day_number)); setDayTitle(d.title); setDayTitleAr(d.title_ar || ""); setDayTheme(d.theme || ""); setDayThemeAr(d.theme_ar || ""); setDayIntro(d.introduction || ""); setDayIntroAr(d.introduction_ar || ""); };
  return (
    <section dir={dir} className="mx-auto max-w-3xl space-y-4 px-4 py-5">
      <Hero icon={<CalendarDays size={24} color="#fde68a" />} eyebrow={t("Admin", "المشرف")} title={t("Programme Manager", "إدارة البرنامج")}
        sub={t("Prepare bilingual content, day by day. New content always starts as a draft.", "جهّز المحتوى باللغتين يومًا بيوم. يبدأ كل محتوى جديد كمسودة.")}
        right={<button className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: "rgba(255,255,255,.14)" }} onClick={() => void loadProgrammes()} aria-label="Refresh"><RefreshCw size={17} /></button>} />

      {/* 1 — season */}
      <Panel step={1} title={t("Season", "الموسم")} hint={t("Choose the season you are working on, or start a new one.", "اختر الموسم الذي تعمل عليه أو ابدأ موسمًا جديدًا.")}>
        <select className={inputClass} value={programmeId} onChange={(e) => setProgrammeId(e.target.value)}>
          <option value="">{t("Select a season", "اختر الموسم")}</option>
          {programmes.map((p) => <option key={p.id} value={p.id}>{p.title} · {p.season}</option>)}
        </select>
        {selected && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3" style={{ background: "#faf6e8" }}>
            <div className="min-w-0">
              <p className="text-sm font-extrabold" style={{ color: C.ink }}>{selected.title} · {selected.season}</p>
              <p className="text-[12px] text-gray-500">{selected.duration_days} {t("days", "يومًا")} · {selected.starts_on || t("Date not set", "لم يحدد التاريخ")}</p>
            </div>
            <div className="flex items-center gap-2">
              <StatusPill on={selected.status === "published"} onLabel={t("Published", "منشور")} offLabel={t("Draft", "مسودة")} />
              <button className={buttonClass} disabled={busy || selected.status === "published"} onClick={() => void publishProgramme()}><Send size={15} />{t("Publish", "نشر")}</button>
            </div>
          </div>
        )}
        <details className="group rounded-2xl border border-dashed p-3" style={{ borderColor: "#d9ceab" }}>
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-extrabold" style={{ color: C.green }}><Plus size={16} /> {t("Create a new season", "إنشاء موسم جديد")}</summary>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Field label={t("Hijri year", "السنة الهجرية")}><input className={inputClass} value={season} onChange={(e) => setSeason(e.target.value)} inputMode="numeric" /></Field>
            <Field label={t("Start date (estimate)", "تاريخ البداية (تقديري)")}><input className={inputClass} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
            <Field label={t("Programme title", "عنوان البرنامج")}><input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label={t("Arabic title", "العنوان العربي")}><input dir="rtl" className={inputClass} value={titleAr} onChange={(e) => setTitleAr(e.target.value)} /></Field>
          </div>
          <button className={`${buttonClass} mt-3`} onClick={() => void createProgramme()} disabled={busy || !season || !title.trim()}><Plus size={16} />{t("Create draft season", "إنشاء موسم كمسودة")}</button>
        </details>
      </Panel>

      {/* 2 — days */}
      {selected && (
        <Panel step={2} title={t("Days", "الأيام")} hint={t("Tap a day to edit it. Green = published, gold = draft, grey = not created yet.", "المس يومًا لتعديله. أخضر = منشور، ذهبي = مسودة، رمادي = غير منشأ.")}
          right={<button className={btnGhost} onClick={() => void createThirtyDayStructure()} disabled={busy}>{t("Fill 30 days", "املأ ٣٠ يومًا")}</button>}>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-10">
            {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => {
              const d = days.find((x) => x.day_number === n);
              const active = d?.id === dayId;
              const st = !d ? { background: "#f3f4f6", color: "#9ca3af", border: "1.5px dashed #d1d5db" } : d.published ? { background: "#dcefe2", color: "#14532d", border: "1.5px solid #9fd0b0" } : { background: "#fdf1d3", color: "#8a5a0a", border: "1.5px solid #ecd08a" };
              return <button key={n} onClick={() => (d ? pickDay(d) : setDayNumber(String(n)))} aria-label={`${t("Day", "اليوم")} ${n}`} className="flex h-11 items-center justify-center rounded-xl text-sm font-black transition active:scale-95" style={{ ...st, outline: active ? `3px solid ${C.green}` : "none", outlineOffset: 1 }}>{n}</button>;
            })}
          </div>
          <div className="grid grid-cols-2 gap-3 border-t pt-4" style={{ borderColor: C.line }}>
            <Field label={t("Day number", "رقم اليوم")}><input className={inputClass} type="number" min="1" max="31" value={dayNumber} onChange={(e) => setDayNumber(e.target.value)} /></Field>
            <Field label={t("Day title", "عنوان اليوم")}><input className={inputClass} value={dayTitle} onChange={(e) => setDayTitle(e.target.value)} /></Field>
            <Field className="col-span-2" label={t("Arabic day title", "عنوان اليوم بالعربية")}><input dir="rtl" className={inputClass} value={dayTitleAr} onChange={(e) => setDayTitleAr(e.target.value)} /></Field>
            <Field label={t("Theme", "المحور")}><input className={inputClass} placeholder={t("optional", "اختياري")} value={dayTheme} onChange={(e) => setDayTheme(e.target.value)} /></Field>
            <Field label={t("Arabic theme", "المحور بالعربية")}><input dir="rtl" className={inputClass} placeholder={t("optional", "اختياري")} value={dayThemeAr} onChange={(e) => setDayThemeAr(e.target.value)} /></Field>
            <Field className="col-span-2" label={t("Introduction", "المقدمة")}><textarea className={areaCls} placeholder={t("optional", "اختياري")} value={dayIntro} onChange={(e) => setDayIntro(e.target.value)} /></Field>
            <Field className="col-span-2" label={t("Arabic introduction", "المقدمة بالعربية")}><textarea dir="rtl" className={areaCls} placeholder={t("optional", "اختياري")} value={dayIntroAr} onChange={(e) => setDayIntroAr(e.target.value)} /></Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className={buttonClass} onClick={() => void createDay()} disabled={busy || !dayTitle.trim()}><Save size={15} />{t("Save day", "حفظ اليوم")}</button>
            {curDay && <button className={btnGhost} onClick={() => void toggleDay(curDay)}>{curDay.published ? t("Unpublish this day", "إلغاء نشر هذا اليوم") : t("Publish this day", "نشر هذا اليوم")}</button>}
          </div>
        </Panel>
      )}

      {/* 3 — activities */}
      {selected && dayId && (
        <Panel step={3} title={t("Activities", "الأنشطة")} hint={curDay ? `${t("Day", "اليوم")} ${curDay.day_number} · ${curDay.title}` : undefined}
          right={<span className="rounded-full px-2.5 py-1 text-xs font-black" style={{ background: C.soft, color: C.green }}>{activities.length}</span>}>
          {activities.length === 0 && <p className="rounded-2xl p-4 text-center text-[13px] text-gray-500" style={{ background: "#faf6e8" }}>{t("No activities yet — add the first one below.", "لا توجد أنشطة بعد — أضف أول نشاط أدناه.")}</p>}
          <ul className="space-y-2">
            {activities.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-2xl border p-3" style={{ borderColor: C.line }}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: C.soft, color: C.green }}><ActIcon type={a.activity_type} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold text-gray-900">{a.title}</span>
                  <span className="mt-0.5 flex items-center gap-2"><span className="text-[11px] font-bold uppercase tracking-wide text-gray-400">{a.activity_type}</span><StatusPill on={a.is_published} onLabel={t("Published", "منشور")} offLabel={t("Draft", "مسودة")} /></span>
                </span>
                <button aria-label={t("Edit", "تعديل")} className={`${btnGhost} !min-h-9 !px-3`} onClick={() => beginEditActivity(a)}><Pencil size={14} /></button>
                <button className={`${btnGhost} !min-h-9 !px-3`} onClick={() => void toggleActivity(a)}>{a.is_published ? t("Unpublish", "إلغاء النشر") : t("Publish", "نشر")}</button>
              </li>
            ))}
          </ul>

          {editingActivityId && (
            <div className="space-y-3 rounded-2xl border p-3" style={{ borderColor: "#bfe0c9", background: "#f3faf5" }}>
              <h5 className="text-sm font-extrabold" style={{ color: C.green }}>{t("Edit activity", "تعديل النشاط")}</h5>
              <Field label={t("Title", "العنوان")}><input className={inputClass} value={editTitle} onChange={(e) => setEditTitle(e.target.value)} /></Field>
              <Field label={t("Arabic title", "العنوان بالعربية")}><input dir="rtl" className={inputClass} value={editTitleAr} onChange={(e) => setEditTitleAr(e.target.value)} /></Field>
              <Field label={t("Description", "الوصف")}><textarea className={areaCls} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} /></Field>
              <Field label={t("English lesson content", "محتوى الدرس بالإنجليزية")}><textarea className={areaCls} value={editContent} onChange={(e) => setEditContent(e.target.value)} /></Field>
              <Field label={t("Arabic lesson content", "محتوى الدرس بالعربية")}><textarea dir="rtl" className={areaCls} value={editContentAr} onChange={(e) => setEditContentAr(e.target.value)} /></Field>
              <Field label={t("Resource URL", "رابط المورد")}><input className={inputClass} value={editResource} onChange={(e) => setEditResource(e.target.value)} /></Field>
              <div className="flex gap-2"><button className={buttonClass} disabled={busy || !editTitle.trim()} onClick={() => void saveActivityEdits()}><Save size={15} />{t("Save changes", "حفظ التعديلات")}</button><button className={btnGhost} onClick={() => setEditingActivityId("")}>{t("Cancel", "إلغاء")}</button></div>
            </div>
          )}

          <details className="rounded-2xl border border-dashed p-3" style={{ borderColor: "#d9ceab" }} open={activities.length === 0}>
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-extrabold" style={{ color: C.green }}><Plus size={16} /> {t("Add an activity", "إضافة نشاط")}</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field label={t("Type", "النوع")}>
                <select className={inputClass} value={activityType} onChange={(e) => setActivityType(e.target.value)}>
                  <option value="lesson">{t("Lesson", "درس")}</option><option value="quran">{t("Qur'an", "القرآن")}</option><option value="audio">{t("Audio", "صوت")}</option><option value="video">{t("Video", "فيديو")}</option><option value="live">{t("Live session", "لقاء مباشر")}</option><option value="quiz">{t("Quiz", "اختبار")}</option><option value="challenge">{t("Challenge", "تحدٍّ")}</option><option value="reflection">{t("Reflection", "تأمل")}</option><option value="resource">{t("Resource", "مورد")}</option>
                </select>
              </Field>
              <Field label={t("Title", "العنوان")}><input className={inputClass} value={activityTitle} onChange={(e) => setActivityTitle(e.target.value)} /></Field>
              <Field label={t("Arabic title", "العنوان العربي")}><input dir="rtl" className={inputClass} value={activityTitleAr} onChange={(e) => setActivityTitleAr(e.target.value)} /></Field>
              <Field label={t("Short description", "وصف مختصر")}><input className={inputClass} value={activityDescription} onChange={(e) => setActivityDescription(e.target.value)} /></Field>
              <Field className="col-span-2" label={t("Lesson / content text", "نص الدرس أو المحتوى")}><textarea className={areaCls} placeholder={t("optional", "اختياري")} value={activityContent} onChange={(e) => setActivityContent(e.target.value)} /></Field>
              <Field className="col-span-2" label={t("Resource URL", "رابط المورد")}><input className={inputClass} placeholder={t("optional", "اختياري")} value={activityResource} onChange={(e) => setActivityResource(e.target.value)} /></Field>
              {activityType === "live" && <Field className="col-span-2" label={t("Live class session", "الحصة المباشرة")}><select className={inputClass} value={selectedLiveSession} onChange={(e) => setSelectedLiveSession(e.target.value)}><option value="">{t("Select an existing LiveClass session", "اختر حصة مباشرة موجودة")}</option>{liveSessions.map((session) => <option key={session.id} value={session.id}>{session.topic || session.topic_ar || session.id.slice(0, 8)} · {session.status || "scheduled"}{session.scheduled_at ? ` · ${new Date(session.scheduled_at).toLocaleString()}` : ""}</option>)}</select></Field>}
            </div>
            <button className={`${buttonClass} mt-3`} onClick={() => void createActivity()} disabled={busy || !activityTitle.trim() || (activityType === "live" && !selectedLiveSession)}><Plus size={15} />{t("Add activity", "إضافة نشاط")}</button>
          </details>

          {activities.filter((a) => a.activity_type === "quiz").map((a) => (
            <div key={a.id} className="space-y-3 rounded-2xl border p-3" style={{ borderColor: "#f1e2b4", background: "#fdf9ec" }}>
              <h5 className="flex items-center gap-2 text-sm font-extrabold" style={{ color: "#8a5a0a" }}><HelpCircle size={16} /> {t("Add questions · ", "إضافة أسئلة · ")}{a.title}</h5>
              <Field label={t("Question", "السؤال")}><input className={inputClass} value={quizQuestion} onChange={(e) => setQuizQuestion(e.target.value)} /></Field>
              <Field label={t("Arabic question", "السؤال بالعربية")}><input dir="rtl" className={inputClass} value={quizQuestionAr} onChange={(e) => setQuizQuestionAr(e.target.value)} /></Field>
              <Field label={t("Options — one per line", "الخيارات — كل خيار في سطر")}><textarea className={areaCls} value={quizOptions} onChange={(e) => setQuizOptions(e.target.value)} /></Field>
              <Field label={t("Correct option number", "رقم الخيار الصحيح")}><input className={inputClass} type="number" min="1" value={quizAnswer} onChange={(e) => setQuizAnswer(e.target.value)} /></Field>
              <Field label={t("Explanation", "التوضيح")}><input className={inputClass} placeholder={t("optional", "اختياري")} value={quizExplanation} onChange={(e) => setQuizExplanation(e.target.value)} /></Field>
              <Field label={t("Arabic explanation", "التوضيح بالعربية")}><input dir="rtl" className={inputClass} placeholder={t("optional", "اختياري")} value={quizExplanationAr} onChange={(e) => setQuizExplanationAr(e.target.value)} /></Field>
              <button className={buttonClass} disabled={busy || !quizQuestion.trim()} onClick={() => void createQuizQuestion(a.id)}><Plus size={15} />{t("Save quiz question", "حفظ سؤال الاختبار")}</button>
            </div>
          ))}
        </Panel>
      )}

      {message && <Notice tone="ok">{message}</Notice>}
      <p className="px-1 text-xs leading-relaxed text-gray-500">{t("Publishing content here does not open the public Ramadan page. The public release switch remains controlled separately after testing.", "نشر المحتوى هنا لا يفتح صفحة رمضان للعامة. يبقى فتح الصفحة خاضعًا لإعداد منفصل بعد الاختبار.")}</p>
    </section>
  );
}
