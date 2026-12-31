import { useEffect, useMemo, useState } from "react";
import { Loader2, MessageCircle, CalendarDays, BookOpen, FolderOpen, Mic, ClipboardList, RefreshCw, Trash2, UserCheck } from "lucide-react";
import SubjectSyllabus from "@/components/classroom/SubjectSyllabus";
import SubjectMaterials from "@/components/classroom/SubjectMaterials";
import SubjectRecordings from "@/components/classroom/SubjectRecordings";
import SubjectAssignments from "@/components/classroom/SubjectAssignments";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { useToast } from "@/hooks/use-toast";
import { CLASS_TZ, generateSessions } from "@/lib/readingClass";

type Cohort = { id: string; title: string; title_ar?: string | null; description?: string | null; description_ar?: string | null; status: string; capacity: number | null; registration_deadline: string | null; auto_approve: boolean; starts_on: string | null; subject_id: string | null };
type Session = { id: string; session_number: number; title: string; title_ar?: string | null; topic?: string | null; topic_ar?: string | null; starts_at: string; duration_minutes: number; join_url: string | null };
type Reg = { id: string; full_name: string; phone: string; email?: string | null; notes?: string | null; level: string; preferred_slot: string | null; status: string; created_at: string; reg_no: number; stage: number };

const input = "h-9 w-full min-w-0 rounded-lg border border-gray-200 bg-white px-2.5 text-xs outline-none focus:border-emerald-600";
const btn = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white disabled:opacity-50";
const card = "space-y-2.5 rounded-xl border border-emerald-900/10 bg-white p-3 shadow-sm";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SLOTS: Record<string, string> = { fajr: "After Fajr", morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night" };
const LEVELS: Record<string, string> = { beginner: "Can't read yet", knows_letters: "Knows letters", slow_reader: "Slow reader" };

const lagosParts = (iso: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: CLASS_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};

export default function ReadingClassManager({ settingsOnly = false, onClose }: { settingsOnly?: boolean; onClose?: () => void } = {}) {
  const { t, dir } = useLanguage();
  const { toast } = useToast();
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [cohortId, setCohortId] = useState("");
  const [activeSection, setActiveSection] = useState<"settings" | "schedule" | "registrations" | "syllabus" | "materials" | "recordings" | "assignments">(() => (new URLSearchParams(window.location.search).get("open") === "registrations" ? "registrations" : "settings"));
  const [sessions, setSessions] = useState<Session[]>([]);
  const [regs, setRegs] = useState<Reg[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [newTitle, setNewTitle] = useState("Basic Quran Reading: Pre-Ramadan");
  const [newTitleAr, setNewTitleAr] = useState("دورة القراءة الأساسية للقرآن قبل رمضان");
  const [newStart, setNewStart] = useState("2027-01-08");
  const [gen, setGen] = useState({ firstDate: "2027-01-08", time: "20:00", duration: "45", weekdays: [1, 3, 5] as number[] });
  const [drafts, setDrafts] = useState<Record<string, { date: string; time: string; url: string }>>({});

  const db = supabase as any;
  const cohort = cohorts.find((c) => c.id === cohortId);

  const isAbort = (error: any) => error?.name === "AbortError" || /abort/i.test(String(error?.message ?? error ?? ""));
  const retryRead = async <T,>(request: () => PromiseLike<T>): Promise<T> => {
    const withTimeout = (promise: PromiseLike<T>) => Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("The connection is slow or was interrupted. Tap Refresh to try again.")), 15000)),
    ]);
    try {
      const first = await withTimeout(request());
      if ((first as any)?.error && isAbort((first as any).error)) return await withTimeout(request());
      return first;
    } catch (error) {
      // One automatic retry: reads are safe to repeat after a stalled or dropped request.
      if (isAbort(error) || /interrupted|fetch|network/i.test(String((error as any)?.message))) return await withTimeout(request());
      throw error;
    }
  };

  const loadCohorts = async () => {
    setLoading(true);
    setLoadFailed(false);
    setMsg("");
    try {
      const { data, error } = await retryRead(() => db.from("reading_class_cohorts").select("id,title,title_ar,description,description_ar,status,capacity,registration_deadline,auto_approve,starts_on,subject_id").order("created_at", { ascending: false }));
      if (error) { setLoadFailed(true); setMsg(isAbort(error) ? "Connection interrupted. Tap Refresh to try again." : `Could not load reading classes: ${error.message}`); return; }
      setCohorts(data ?? []);
      if (!cohortId && data?.[0]) setCohortId(data[0].id);
    } catch (error: any) {
      setLoadFailed(true);
      setMsg(isAbort(error) ? "Connection interrupted. Tap Refresh to try again." : (error?.message ?? "Unable to load reading classes."));
    } finally {
      setLoading(false);
    }
  };
  const loadDetail = async (id: string) => {
    if (!id) return;
    try {
      const [s, r] = await Promise.all([
        retryRead(() => db.from("reading_class_sessions").select("id,session_number,title,title_ar,topic,topic_ar,starts_at,duration_minutes,join_url").eq("cohort_id", id).order("session_number")),
        retryRead(() => db.from("reading_class_registrations").select("id,full_name,phone,email,notes,level,preferred_slot,status,created_at,reg_no,stage").eq("cohort_id", id).order("created_at", { ascending: false })),
      ]);
      if (s.error || r.error) {
        const error = s.error || r.error;
        setMsg(isAbort(error) ? "Connection interrupted. Please refresh to try again." : error.message);
        return;
      }
      const rows = (s.data ?? []) as Session[];
      setSessions(rows);
      setRegs((r.data ?? []) as Reg[]);
      setDrafts(Object.fromEntries(rows.map((x) => [x.id, { ...lagosParts(x.starts_at), url: x.join_url ?? "" }])));
    } catch (error: any) {
      setMsg(isAbort(error) ? "Connection interrupted. Please refresh to try again." : (error?.message ?? "Unable to load class details."));
    }
  };
  useEffect(() => { void loadCohorts(); }, []);
  useEffect(() => { void loadDetail(cohortId); }, [cohortId]);
  useEffect(() => {
    if (!cohortId) return;
    const channel = supabase.channel("ramadan-reading-registrations-" + cohortId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "reading_class_registrations", filter: "cohort_id=eq." + cohortId }, (payload) => {
        const row = payload.new as any;
        void loadDetail(cohortId);
        toast({ title: "New Ramadan reading class registration", description: (row?.full_name || "A student") + " has registered. Open Settings to review and confirm." });
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [cohortId, toast]);

  const run = async (fn: () => Promise<{ error: any } | void>, ok: string) => {
    setBusy(true); setMsg("");
    let res: { error: any } | void;
    try { res = await fn(); }
    catch (error: any) {
      setMsg(isAbort(error) ? "Connection interrupted. Please refresh and try again." : (error?.message ?? "The action could not be completed."));
      setBusy(false);
      return false;
    }
    setBusy(false);
    if (res && (res as any).error) { setMsg((res as any).error.message); return false; }
    // Keep the workspace clean; successful actions do not need a banner.
    return true;
  };

  const createCohort = () => run(async () => {
    // Every reading-class cohort gets its own Subject workspace so syllabus,
    // linked lessons, materials, recordings and assignments use the same
    // data model and student-facing components as ordinary Tahleem subjects.
    const { data: subject, error: subjectError } = await db.from("subjects").insert({
      title: newTitle.trim(), title_ar: newTitleAr.trim() || null,
      description: "Pre-Ramadan basic Quran reading class",
      is_active: true, icon: "BookOpen", total_sessions: 12,
      level: "beginner", levels: ["beginner", "intermediate", "advanced"],
      visibility: "all", materials_locked: false, is_compulsory: true,
      delivery_mode: "group", term_mode: "all",
    }).select("id").single();
    if (subjectError) return { error: subjectError };
    const { data: created, error } = await db.from("reading_class_cohorts").insert({
      title: newTitle, title_ar: newTitleAr, starts_on: newStart || null,
      status: "draft", subject_id: subject.id,
    }).select("id").single();
    if (error) await db.from("subjects").delete().eq("id", subject.id);
    if (created?.id) { setCohortId(created.id); setActiveSection("schedule"); }
    await loadCohorts();
    return { error };
  }, t("Class created with its subject workspace.", "تم إنشاء الدورة وربط مساحة المادة بها."));

  const setStatus = (status: string) => run(async () => {
    const { error } = await db.from("reading_class_cohorts").update({ status }).eq("id", cohortId);
    await loadCohorts();
    return { error };
  }, t("Status updated.", "تم تحديث الحالة."));

  const generate = () => run(async () => {
    const list = generateSessions({ firstDate: gen.firstDate, weekdays: gen.weekdays, time: gen.time, durationMinutes: Number(gen.duration) || 45 });
    if (!list.length) return { error: { message: t("Pick a start date, time and at least one weekday.", "اختر تاريخ البداية والوقت ويومًا واحدًا على الأقل.") } };
    const { error } = await db.from("reading_class_sessions").upsert(list.map((s) => ({ ...s, cohort_id: cohortId })), { onConflict: "cohort_id,session_number" });
    await loadDetail(cohortId);
    return { error };
  }, t("Schedule generated. Add the join link to each session.", "تم إنشاء الجدول. أضف رابط الدخول لكل حصة."));

  const saveSession = (s: Session) => run(async () => {
    const d = drafts[s.id];
    const starts = new Date(`${d.date}T${d.time}:00+01:00`);
    if (isNaN(starts.getTime())) return { error: { message: "Invalid date or time" } };
    const { error } = await db.from("reading_class_sessions").update({ starts_at: starts.toISOString(), join_url: d.url.trim() || null }).eq("id", s.id);
    await loadDetail(cohortId);
    return { error };
  }, t(`Session ${s.session_number} saved.`, `تم حفظ الحصة ${s.session_number}.`));

  const deleteSession = (s: Session) => {
    if (!window.confirm(`Delete session ${s.session_number}: ${s.title}?`)) return;
    void run(async () => {
      const { error } = await db.from("reading_class_sessions").delete().eq("id", s.id);
      await loadDetail(cohortId);
      return { error };
    }, t("Session deleted.", "تم حذف الحصة."));
  };

  const setRegStatus = (id: string, status: string) => run(async () => {
    const { error } = await db.from("reading_class_registrations").update({ status }).eq("id", id);
    await loadDetail(cohortId);
    return { error };
  }, t("Registration updated.", "تم تحديث التسجيل."));

  const readyIds = regs.filter((r) => r.status === "pending" && r.stage >= 6).map((r) => r.id);
  const confirmAll = readyIds.length > 0 && (
    <button type="button" disabled={busy} className="mb-2 min-h-10 w-full rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white disabled:opacity-50"
      onClick={() => void run(async () => {
        const { error } = await db.from("reading_class_registrations").update({ status: "approved" }).in("id", readyIds);
        await loadDetail(cohortId);
        return { error };
      }, t("Students confirmed.", "تم تأكيد الطلاب."))}>
      {t("Confirm all who finished the exercise", "تأكيد كل من أكمل التمرين")} ({readyIds.length})
    </button>
  );

  const saveLimits = (patch: Partial<Cohort>) => run(async () => {
    const { error } = await db.from("reading_class_cohorts").update(patch).eq("id", cohortId);
    if (!error) await loadCohorts();
    return { error };
  });

  const slotTally = useMemo(() => {
    const m: Record<string, number> = {};
    regs.filter((r) => r.status !== "rejected").forEach((r) => { if (r.preferred_slot) m[r.preferred_slot] = (m[r.preferred_slot] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [regs]);

  return (
    <div dir={dir} className="mx-auto max-w-2xl space-y-2.5 px-2.5 py-2.5">
      {settingsOnly && <div className="flex items-center justify-between gap-3 px-1"><div><h2 className="text-lg font-black text-emerald-950">{t("Pre-Ramadan Basic Class settings", "إعدادات دورة القراءة قبل رمضان")}</h2><p className="text-xs text-gray-500">{t("Manage registration and student access.", "إدارة التسجيل ودخول الطلاب.")}</p></div>{onClose && <button type="button" onClick={onClose} className="min-h-9 rounded-lg border border-emerald-900/15 bg-white px-3 text-xs font-bold text-emerald-900">{t("Back to classroom", "العودة إلى الفصل")}</button>}</div>}
      {msg && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">{msg}</p>}

      {!settingsOnly && <section className="space-y-2 rounded-xl border border-emerald-900/10 bg-white p-2.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-gray-500">{loading ? t("Loading saved classes…", "جارٍ تحميل الدورات…") : `${cohorts.length} ${t("saved classes", "دورات محفوظة")} · ${sessions.length} ${t("sessions", "حصص")}`}</span>
          <button type="button" disabled={loading} onClick={() => void loadCohorts()} className="inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold text-emerald-800 disabled:opacity-50"><RefreshCw size={13} className={loading ? "animate-spin" : ""}/>{t("Refresh", "تحديث")}</button>
        </div>
        {loading && <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-900"><Loader2 size={15} className="animate-spin"/>{t("Loading classes and saved settings…", "جارٍ تحميل الدورات والإعدادات المحفوظة…")}</div>}
        {!loading && !loadFailed && cohorts.length === 0 && <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{t("No classes are visible to this admin account. If classes exist in Supabase, check the admin role and reading_class_cohorts access policy.", "لا تظهر دورات لهذا الحساب الإداري. إذا كانت الدورات موجودة في Supabase فتحقق من صلاحية المشرف وسياسة الوصول.")}</p>}
        <div className="flex items-center justify-between gap-2">
          <h2 className=" text-xs font-extrabold text-gray-900">{t("Reading class", "دورة القراءة")}</h2>
        </div>
        {cohorts.length > 0 && (
          <select className={input} value={cohortId} onChange={(e) => { setCohortId(e.target.value); }}>
            {cohorts.map((c) => <option key={c.id} value={c.id}>{c.title} ({c.status})</option>)}
          </select>
        )}
        {cohort && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(["draft", "open", "closed"] as const).map((s) => (
              <button key={s} disabled={busy} onClick={() => void setStatus(s)} className="min-h-8 rounded-lg px-2.5 text-[11px] font-bold"
                style={cohort.status === s ? { background: "#064E3B", color: "#fff" } : { background: "#f3f4f6", color: "#374151" }}>{s}</button>
            ))}
            <span className="text-[11px] text-gray-500">{t("Public link:", "الرابط العام:")} /reading-class</span>
          </div>
        )}
        <details>
          <summary className="cursor-pointer text-xs font-bold text-emerald-800">{t("Create a new class", "إنشاء دورة جديدة")}</summary>
          <div className="mt-2 space-y-2">
            <input className={input} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
            <input className={input} dir="rtl" value={newTitleAr} onChange={(e) => setNewTitleAr(e.target.value)} />
            <input className={input} type="date" value={newStart} onChange={(e) => setNewStart(e.target.value)} />
            <button className={btn} disabled={busy || !newTitle.trim()} onClick={() => void createCohort()}>{t("Create draft", "إنشاء مسودة")}</button>
          </div>
        </details>
      </section>}

      {cohort && (
        <>
          {cohort.subject_id ? (
            <>
              {!settingsOnly && <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-emerald-900/10 bg-[#f8faf7] p-1.5 shadow-sm">
                {([
                  ["settings", ClipboardList, "Settings"],
                  ["schedule", CalendarDays, "Schedule"],
                  ["syllabus", BookOpen, "Syllabus & lessons"],
                  ["materials", FolderOpen, "Materials"],
                  ["recordings", Mic, "Recordings"],
                  ["assignments", ClipboardList, "Assignments"],
                  ["registrations", UserCheck, "Registrations"],
                ] as const).map(([id, Icon, label]) => (
                  <button key={id} type="button" onClick={() => setActiveSection(id)}
                    className="flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold transition-colors"
                    style={activeSection === id ? { background: "#064E3B", color: "#fff" } : { background: "#fff", color: "#475569" }}>
                    <Icon size={15} />{t(label, label)}
                  </button>
                ))}
              </div>}
              {activeSection === "syllabus" && <section className={card}><h2 className="font-black text-gray-900">{t("Syllabus & lessons", "المنهج والدروس")}</h2><SubjectSyllabus subjectId={cohort.subject_id} /></section>}
              {activeSection === "materials" && <section className={card}><h2 className="font-black text-gray-900">{t("Learning materials", "المواد التعليمية")}</h2><SubjectMaterials subjectId={cohort.subject_id} /></section>}
              {activeSection === "recordings" && <section className={card}><h2 className="font-black text-gray-900">{t("Class recordings", "تسجيلات الحصص")}</h2><SubjectRecordings subjectId={cohort.subject_id} /></section>}
              {activeSection === "assignments" && <section className={card}><h2 className="font-black text-gray-900">{t("Assignments", "الواجبات")}</h2><SubjectAssignments subjectId={cohort.subject_id} /></section>}
            </>
          ) : (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t("This class needs a linked subject workspace before learning sections can be managed.", "تحتاج هذه الدورة إلى ربط مادة قبل إدارة أقسام التعلم.")}</p>
          )}
          {activeSection === "settings" && <section className={card}>
            <h2 className="text-sm font-extrabold text-gray-900">{t("Programme settings", "إعدادات البرنامج")}</h2>
            <p className="text-xs text-gray-500">{t("Control registration, countdown and student access from here.", "تحكم في التسجيل والعد التنازلي ودخول الطلاب من هنا.")}</p>
            <label className="block text-xs font-bold text-gray-700">{t("Course title", "عنوان الدورة")}
              <input className={input} key={cohort.id + cohort.title} defaultValue={cohort.title} onBlur={(e) => { const v=e.target.value.trim(); if(v && v!==cohort.title) void saveLimits({title:v}); }} />
            </label>
            <label className="block text-xs font-bold text-gray-700">{t("Arabic title", "العنوان بالعربية")}
              <input dir="rtl" className={input} key={cohort.id + (cohort.title_ar ?? "")} defaultValue={cohort.title_ar ?? ""} onBlur={(e) => { const v=e.target.value.trim(); if(v!==(cohort.title_ar ?? "")) void saveLimits({title_ar:v || null} as any); }} />
            </label>
            <label className="block text-xs font-bold text-gray-700">{t("Course description", "وصف الدورة")}
              <textarea className={input + " min-h-16 py-2"} key={cohort.id + (cohort.description ?? "")} defaultValue={cohort.description ?? ""} onBlur={(e) => { const v=e.target.value.trim(); if(v!==(cohort.description ?? "")) void saveLimits({description:v || null} as any); }} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-bold text-gray-700">{t("Countdown / start date", "تاريخ العد التنازلي / البداية")}
                <input className={input} type="date" key={cohort.id + (cohort.starts_on ?? "")} defaultValue={cohort.starts_on ?? ""} onBlur={(e) => void saveLimits({starts_on:e.target.value || null})} />
              </label>
              <label className="text-xs font-bold text-gray-700">{t("Registration deadline (Lagos)", "موعد إغلاق التسجيل")}
                <input className={input} type="datetime-local" key={cohort.id + (cohort.registration_deadline ?? "")} defaultValue={cohort.registration_deadline ? `${lagosParts(cohort.registration_deadline).date}T${lagosParts(cohort.registration_deadline).time}` : ""} onBlur={(e) => void saveLimits({registration_deadline:e.target.value ? new Date(`${e.target.value}:00+01:00`).toISOString() : null})} />
              </label>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 text-xs font-bold text-emerald-950">
              <span><span className="block">{t("Automatic approval", "الموافقة التلقائية")}</span><span className="mt-0.5 block font-normal text-emerald-800">{t("Approve new registrations immediately.", "الموافقة على التسجيلات الجديدة فورًا.")}</span></span>
              <input type="checkbox" className="h-5 w-5 accent-emerald-800" checked={cohort.auto_approve} disabled={busy} onChange={(e) => void saveLimits({auto_approve:e.target.checked})} />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-bold text-gray-700">{t("Student capacity", "سعة الطلاب")}
                <input className={input} type="number" min={1} key={cohort.id + String(cohort.capacity ?? 30)} defaultValue={cohort.capacity ?? 30} onBlur={(e) => void saveLimits({capacity:Number(e.target.value) || 30})} />
              </label>
              <div className="text-xs font-bold text-gray-700">{t("Programme status", "حالة البرنامج")}
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(["draft","open","closed"] as const).map((s) => <button key={s} disabled={busy} onClick={() => void setStatus(s)} className="min-h-8 rounded-lg px-2.5 text-[11px] font-bold" style={cohort.status===s?{background:"#064E3B",color:"#fff"}:{background:"#f3f4f6",color:"#374151"}}>{s}</button>)}
                </div>
              </div>
            </div>
            <p className="text-[11px] text-gray-500">{t("Closing registration does not remove approved students or their learning progress. Draft hides the programme from students.", "إغلاق التسجيل لا يحذف الطلاب المقبولين أو تقدمهم التعليمي. المسودة تخفي البرنامج عن الطلاب.")}</p>
            <div className="border-t border-emerald-900/10 pt-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div><h3 className="text-sm font-extrabold text-gray-900">{t("Registered students", "الطلاب المسجلون")}</h3><p className="text-[11px] text-gray-500">{t("Review applications, track exercise completion and confirm students.", "راجع الطلبات وتابع إكمال التمارين وأكد الطلاب.")}</p></div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-900">{regs.length}</span>
              </div>
              <div className="mb-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-amber-50 p-2"><div className="text-lg font-black text-amber-800">{regs.filter(r => r.status === "pending").length}</div><div className="text-[10px] font-bold text-amber-900">{t("Pending", "قيد المراجعة")}</div></div>
                <div className="rounded-lg bg-emerald-50 p-2"><div className="text-lg font-black text-emerald-800">{regs.filter(r => r.status === "approved").length}</div><div className="text-[10px] font-bold text-emerald-900">{t("Confirmed", "مؤكد")}</div></div>
                <div className="rounded-lg bg-gray-100 p-2"><div className="text-lg font-black text-gray-800">{regs.length}</div><div className="text-[10px] font-bold text-gray-700">{t("Total", "الإجمالي")}</div></div>
              </div>
              {confirmAll}
              {regs.length === 0 ? <p className="rounded-lg bg-gray-50 p-4 text-center text-xs text-gray-500">{t("No students have registered yet.", "لم يسجل أي طالب بعد.")}</p> : regs.map((r) => {
                const pct = Math.min(100, Math.round((Number(r.stage || 0) / 6) * 100));
                return <div key={r.id} className="mb-2 rounded-xl border border-gray-100 bg-gray-50 p-3">
                  <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate text-xs font-extrabold text-gray-900">{r.full_name}</p><p className="text-[11px] text-gray-600">{r.phone}{r.email ? " · " + r.email : ""}</p><p className="text-[11px] text-gray-500">{LEVELS[r.level] ?? r.level} · {SLOTS[r.preferred_slot ?? ""] ?? t("No preferred time", "لا يوجد وقت مفضل")}</p></div>
                    <span className={ "shrink-0 rounded-full px-2 py-1 text-[10px] font-extrabold " + (r.status === "approved" ? "bg-emerald-100 text-emerald-800" : r.status === "rejected" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800")}>{r.status === "approved" ? t("Confirmed", "مؤكد") : r.status === "rejected" ? t("Rejected", "مرفوض") : t("Pending", "قيد المراجعة")}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] font-bold text-gray-600"><span>{t("Registration progress", "تقدم التسجيل")} · {r.stage}/6</span><span>{pct}%</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-emerald-600" style={{ width: pct + "%" }} /></div>
                  {r.notes && <p className="mt-2 text-[11px] text-gray-600">{t("Notes:", "ملاحظات:")} {r.notes}</p>}
                  <div className="mt-2 flex flex-wrap gap-2"><a href={"https://wa.me/" + r.phone.replace(/\D/g, "")} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center rounded-lg bg-emerald-100 px-3 text-[11px] font-bold text-emerald-900">{t("WhatsApp", "واتساب")}</a>
                    {r.status !== "approved" && <button disabled={busy} onClick={() => void setRegStatus(r.id, "approved")} className="min-h-8 rounded-lg bg-emerald-800 px-3 text-[11px] font-bold text-white disabled:opacity-50">{t("Confirm student", "تأكيد الطالب")}</button>}
                    {r.status !== "rejected" && <button disabled={busy} onClick={() => void setRegStatus(r.id, "rejected")} className="min-h-8 rounded-lg bg-gray-200 px-3 text-[11px] font-bold text-gray-800 disabled:opacity-50">{t("Reject", "رفض")}</button>}
                  </div>
                </div>;
              })}
            </div>
          </section>}
          {activeSection === "schedule" && <section className={card}>
            <h2 className="text-sm font-extrabold text-gray-900">{t("Generate the schedule", "إنشاء الجدول")}</h2>
            <p className="text-xs text-gray-500">{t("Creates the 12-session curriculum. Time is Lagos time (WAT). Re-running keeps join links.", "ينشئ 12 حصة حسب المنهج. الوقت بتوقيت لاغوس، وإعادة التنفيذ تحفظ الروابط.")}</p>
            <div className="grid grid-cols-3 gap-2">
              <input className={input} type="date" value={gen.firstDate} onChange={(e) => setGen({ ...gen, firstDate: e.target.value })} />
              <input className={input} type="time" value={gen.time} onChange={(e) => setGen({ ...gen, time: e.target.value })} />
              <input className={input} type="number" min={10} max={240} value={gen.duration} onChange={(e) => setGen({ ...gen, duration: e.target.value })} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((d, i) => {
                const on = gen.weekdays.includes(i);
                return <button key={d} type="button" onClick={() => setGen({ ...gen, weekdays: on ? gen.weekdays.filter((x) => x !== i) : [...gen.weekdays, i] })}
                  className="min-h-9 rounded-lg px-3 text-xs font-bold" style={on ? { background: "#064E3B", color: "#fff" } : { background: "#f3f4f6", color: "#374151" }}>{d}</button>;
              })}
            </div>
            <button className={btn} disabled={busy} onClick={() => void generate()}>{busy && <Loader2 size={16} className="animate-spin" />} {t("Generate 12 sessions", "إنشاء 12 حصة")}</button>
          </section>}

          {activeSection === "schedule" && sessions.length > 0 && (
            <section className={card}>
              <h2 className="text-sm font-extrabold text-gray-900">{t("Sessions", "الحصص")}</h2>
              {sessions.map((s) => {
                const d = drafts[s.id]; if (!d) return null;
                const set = (patch: Partial<typeof d>) => setDrafts({ ...drafts, [s.id]: { ...d, ...patch } });
                return (
                  <div key={s.id} className="space-y-2 rounded-xl bg-gray-50 p-3">
                    <div className="text-xs font-bold text-gray-900">{s.session_number}. {s.title}</div>
                    <div className="grid grid-cols-2 gap-2">
                      <input className={input} type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} />
                      <input className={input} type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} />
                    </div>
                    <input className={input} placeholder={t("Join link (Zoom / Meet / LiveKit)", "رابط الدخول (زوم / ميت)")} value={d.url} onChange={(e) => set({ url: e.target.value })} />
                    <div className="flex items-center gap-2"><button className={btn} disabled={busy} onClick={() => void saveSession(s)}>{t("Save date & link", "حفظ الموعد والرابط")}</button><button type="button" disabled={busy} onClick={() => deleteSession(s)} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-red-50 px-3 text-xs font-bold text-red-700"><Trash2 size={14}/>{t("Delete", "حذف")}</button></div>
                  </div>
                );
              })}
            </section>
          )}

          {activeSection === "registrations" && <section className={card}>
            <h2 className="text-sm font-extrabold text-gray-900">{t("Reading class registrations", "تسجيلات دورة القراءة")} ({regs.length}{cohort.capacity ? ` / ${cohort.capacity}` : ""})</h2>
            {slotTally.length > 0 && <p className="text-xs text-gray-600">{t("Preferred times:", "الأوقات المفضلة:")} {slotTally.map(([k, n]) => `${SLOTS[k] ?? k} ${n}`).join(" · ")}</p>}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg bg-amber-50 p-2"><div className="text-lg font-black text-amber-800">{regs.filter(r => r.status === "pending").length}</div><div className="text-[10px] font-bold text-amber-900">{t("Awaiting review", "بانتظار المراجعة")}</div></div>
              <div className="rounded-lg bg-emerald-50 p-2"><div className="text-lg font-black text-emerald-800">{regs.filter(r => r.status === "approved").length}</div><div className="text-[10px] font-bold text-emerald-900">{t("Confirmed", "مؤكد")}</div></div>
              <div className="rounded-lg bg-gray-100 p-2"><div className="text-lg font-black text-gray-800">{regs.length}</div><div className="text-[10px] font-bold text-gray-700">{t("Total registered", "إجمالي المسجلين")}</div></div>
            </div>
            {confirmAll}
            {regs.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-gray-50 p-3">
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-gray-900">TAH-RAM-{String(r.reg_no).padStart(3, "0")} {r.full_name}</div>
                  <div className="text-xs text-emerald-800">{r.phone}{r.email ? ` · ${r.email}` : ""}</div>
                  <div className="text-xs text-gray-500">{LEVELS[r.level] ?? r.level} · {SLOTS[r.preferred_slot ?? ""] ?? "-"} · {new Date(r.created_at).toLocaleDateString("en-NG")}</div>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="text-[10px] font-bold text-gray-600">{t("Practice progress", "تقدم التمارين")}: {Math.min(100, Math.round((r.stage / 6) * 100))}%</span>
                    <div className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.min(100, Math.round((r.stage / 6) * 100))}%` }} /></div>
                  </div>
                  {r.notes && <p className="text-[11px] text-gray-600">{t("Notes:", "ملاحظات:")} {r.notes}</p>}
                  <div className="text-[10px] font-extrabold uppercase tracking-wide" style={{ color: r.status === "approved" ? "#047857" : r.status === "rejected" ? "#b91c1c" : "#b45309" }}>{r.status === "approved" ? t("Confirmed", "مؤكد") : r.status === "rejected" ? t("Rejected", "مرفوض") : t("Awaiting confirmation", "بانتظار التأكيد")}</div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <a aria-label="WhatsApp" href={`https://wa.me/${r.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800"><MessageCircle size={16} /></a>
                  {r.status !== "approved" && <button disabled={busy} className="h-9 rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white disabled:opacity-50" onClick={() => void setRegStatus(r.id, "approved")}>{t("Confirm", "تأكيد")}</button>}
                  {r.status !== "rejected" && <button disabled={busy} className="h-9 rounded-lg bg-gray-200 px-3 text-xs font-bold text-gray-800 disabled:opacity-50" onClick={() => void setRegStatus(r.id, "rejected")}>{t("Reject", "رفض")}</button>}
                </div>
              </div>
            ))}
            {!regs.length && <p className="text-sm text-gray-500">{t("No registrations yet.", "لا توجد تسجيلات بعد.")}</p>}
          </section>}
        </>
      )}
    </div>
  );
}
