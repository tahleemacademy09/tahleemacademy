import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, Copy, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { useNow } from "@/components/readingclass/ClassCountdown";
import LetterJourney from "@/components/readingclass/LetterJourney";
import { LightCountdown, ProgrammeAccess, ProgrammeWelcome } from "@/components/readingclass/ProgrammeEntry";
import ClassLibrary from "@/components/readingclass/ClassLibrary";
import ReadingClassManager from "@/components/readingclass/ReadingClassManager";
import ReadingPushButton, { removeReadingPush } from "@/components/readingclass/ReadingPushButton";
import { fmtLagos, sessionStates } from "@/lib/readingClass";
import { useLiveClass } from "@/contexts/LiveClassContext";
import { useAuth } from "@/contexts/AuthContext";

type Cohort = { id: string; title: string; title_ar: string | null; description: string | null; description_ar: string | null; status: string; capacity: number | null; subject_id: string | null; starts_on: string | null };
type Session = { id: string; session_number: number; title: string; title_ar: string | null; topic: string | null; topic_ar: string | null; starts_at: string; duration_minutes: number; has_link: boolean };

const keyFor = (id: string) => `reading-class-code:${id}`;
const readCode = (id: string) => { try { return localStorage.getItem(keyFor(id)) || ""; } catch { return ""; } };
const saveCode = (id: string, code: string) => { try { localStorage.setItem(keyFor(id), code); } catch { /* storage unavailable */ } };

export default function ReadingClass({ staff = false, onBack }: { staff?: boolean; onBack?: () => void } = {}) {
  const { t, dir, language } = useLanguage();
  const { joinClass, inCall, activeSubject } = useLiveClass();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const lang = language === "ar" ? "ar" : "en";
  const now = useNow(15000);
  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [regStatus, setRegStatus] = useState<{ full_name: string; status: string; reg_no: number; stage: number } | null>(null);
  const [seats, setSeats] = useState<{ taken: number; capacity: number; deadline: string | null } | null>(null);
  const [form, setForm] = useState({ full_name: "", phone: "", email: "", level: "beginner", preferred_slot: "evening", notes: "" });
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState({ id: "", last4: "" });
  const [loginMsg, setLoginMsg] = useState("");
  const [joinMsg, setJoinMsg] = useState("");
  const [joinBusy, setJoinBusy] = useState(false);
  const [teacherAt, setTeacherAt] = useState<string | null>(null);
  const [showProgrammeSettings, setShowProgrammeSettings] = useState(() => new URLSearchParams(window.location.search).get("open") === "registrations");
  // ?step=register | signin keeps the phone's Back button returning to the welcome screen.
  const [params, setParams] = useSearchParams();
  const step = params.get("step");
  const goStep = (next: "register" | "signin" | null, replace = false) => {
    setError(""); setLoginMsg("");
    setParams(next ? { step: next } : {}, { replace });
  };

  useEffect(() => {
    (async () => {
      const { data: c, error: ce } = await (supabase as any).from("reading_class_cohorts")
        .select("id,title,title_ar,description,description_ar,status,capacity,subject_id,starts_on").neq("status", "draft")
        .order("starts_on", { ascending: false }).limit(1).maybeSingle();
      if (ce) setError(ce.message);
      if (c) {
        setCohort(c as Cohort);
        const { data: s } = await (supabase as any).rpc("get_reading_class_schedule", { p_cohort_id: c.id });
        setSessions((s ?? []) as Session[]);
        const { data: st } = await (supabase as any).rpc("get_reading_class_seats", { p_cohort_id: c.id });
        setSeats(st?.[0] ?? null);
      }
      setLoading(false);
    })();
  }, []);

  // Ramadan students have their own programme sign-in. Keep that access
  // independently of the normal Tahleem student login, and restore it from
  // the saved Ramadan access code until the student explicitly signs out.
  useEffect(() => {
    if (!cohort) return;
    let cancelled = false;
    const restore = async () => {
      const saved = readCode(cohort.id);
      if (!saved || cancelled) return;
      setCode(saved);
      const { data: r } = await (supabase as any).rpc("check_reading_class_registration", {
        p_cohort_id: cohort.id, p_code: saved
      });
      if (!cancelled && r?.[0]) setRegStatus(r[0]);
    };
    void restore();
    return () => { cancelled = true; };
  }, [cohort?.id]);

  // Show "teacher is in class" to students who have the page open.
  useEffect(() => {
    if (!cohort) return;
    const check = () => void (supabase as any).from("reading_class_cohorts").select("teacher_joined_at").eq("id", cohort.id)
      .maybeSingle().then(({ data }: any) => setTeacherAt(data?.teacher_joined_at ?? null));
    check();
    const id = setInterval(check, 30000);
    return () => clearInterval(id);
  }, [cohort]);

  const waitingStatus = regStatus?.status === "pending";
  useEffect(() => {
    if (!cohort || !code || !waitingStatus) return;
    const id = setInterval(() => void (supabase as any).rpc("check_reading_class_registration", { p_cohort_id: cohort.id, p_code: code })
      .then(({ data }: any) => { if (data?.[0]) setRegStatus(data[0]); }), 20000);
    return () => clearInterval(id);
  }, [cohort, code, waitingStatus]);

  const states = useMemo(() => sessionStates(sessions, now), [sessions, now]);
  const focusIdx = states.findIndex((s) => s === "live" || s === "next");
  const focus = focusIdx >= 0 ? sessions[focusIdx] : null;
  const live = focus && states[focusIdx] === "live";

  // The admin's cohort start date is the authoritative programme start date.
  // Reuse the first scheduled session's Lagos-time clock time, but never let
  // a stale/mismatched session date override the date configured in Settings.
  const classStartMs = cohort?.starts_on
    ? (() => {
        const firstSession = sessions[0];
        const time = firstSession
          ? new Intl.DateTimeFormat("en-GB", {
              timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
            }).format(new Date(firstSession.starts_at))
          : "00:00";
        return new Date(`${cohort.starts_on}T${time}:00+01:00`).getTime();
      })()
    : (focus ? new Date(focus.starts_at).getTime() : null);

  const deadlineMs = seats?.deadline ? new Date(seats.deadline).getTime() : null;
  const full = !!seats && seats.taken >= seats.capacity;
  const open = cohort?.status === "open" && !full && (!deadlineMs || now < deadlineMs);
  const stage = regStatus?.stage ?? 0;
  const passed = !!regStatus && stage >= 6;
  const journeyActive = !!regStatus && !passed;
  const code3 = regStatus ? `TAH-RAM-${String(regStatus.reg_no).padStart(3, "0")}` : "";

  const passStage = async () => {
    if (!cohort) return;
    setError("");
    const { error: err } = await (supabase as any).rpc("save_reading_class_stage", { p_cohort_id: cohort.id, p_code: code, p_stage: stage + 1 });
    if (err) { setError(err.message); return; }
    setRegStatus((r) => r && { ...r, stage: stage + 1 });
  };

  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    if (!cohort) return;
    setBusy(true); setLoginMsg("");
    const { data, error: err } = await (supabase as any).rpc("login_reading_class", { p_cohort_id: cohort.id, p_student_id: login.id, p_last4: login.last4 });
    if (err || !data) {
      setBusy(false);
      setLoginMsg(err?.message ?? t("That ID and number don't match. After 5 wrong tries, wait 15 minutes.", "الرقم غير مطابق. بعد ٥ محاولات خاطئة انتظر ١٥ دقيقة."));
      return;
    }
    const { data: r } = await (supabase as any).rpc("check_reading_class_registration", { p_cohort_id: cohort.id, p_code: data });
    saveCode(cohort.id, data as string);
    setCode(data as string);
    setRegStatus(r?.[0] ?? null);
    setBusy(false);
    goStep(null, true);
  };

  const signOut = () => { if (cohort) void removeReadingPush(cohort.id, code); if (cohort) saveCode(cohort.id, ""); setCode(""); setRegStatus(null); setLogin({ id: "", last4: "" }); };

  const register = async (e: FormEvent) => {
    e.preventDefault();
    if (!cohort) return;
    if (form.phone.replace(/\D/g, "").length < 10) { setError(t("Enter your full WhatsApp number, e.g. +234 801 234 5678.", "أدخل رقم الواتساب كاملًا.")); return; }
    setBusy(true); setError("");
    const { data, error: err } = await (supabase as any).rpc("register_reading_class", {
      p_cohort_id: cohort.id, p_full_name: form.full_name, p_phone: form.phone, p_email: form.email,
      p_level: form.level, p_preferred_slot: form.preferred_slot, p_notes: form.notes,
    });
    if (err) { setBusy(false); setError(err.message); return; }
    saveCode(cohort.id, data as string);
    setCode(data as string);
    const { data: r } = await (supabase as any).rpc("check_reading_class_registration", { p_cohort_id: cohort.id, p_code: data });
    setRegStatus(r?.[0] ?? null);
    setBusy(false);
    goStep(null, true);
  };

  // Opens the live classroom straight away; nobody has to start it first.
  const join = async () => {
    if (joinBusy || !cohort) return;
    setJoinBusy(true);
    setJoinMsg("");
    const { data, error: linkError } = await (supabase as any).rpc("join_reading_class_room", { p_cohort_id: cohort.id, p_code: code });
    if (linkError || !data) {
      setJoinBusy(false);
      setJoinMsg(linkError?.message ?? t("The class room isn't ready yet.", "الفصل غير جاهز بعد."));
      return;
    }
    // Programme students have no Tahleem account. They enter the teacher's live
    // room (same LiveKit room) through the guest page, using their registered name.
    if (!staff) {
      setJoinBusy(false);
      navigate(`${data}?name=${encodeURIComponent(regStatus?.full_name ?? "")}`);
      return;
    }
    // Keep the existing Ramadan registration check above, but enter through
    // Tahleem's authenticated classroom overlay instead of the standalone guest room.
    if (!cohort.subject_id) {
      setJoinBusy(false);
      setJoinMsg(t("The normal classroom has not been linked to this programme yet.", "لم يتم ربط الفصل المعتاد بهذا البرنامج بعد."));
      return;
    }
    const { data: subject, error: subjectError } = await (supabase as any)
      .from("subjects").select("*").eq("id", cohort.subject_id).maybeSingle();
    if (subjectError || !subject) {
      setJoinBusy(false);
      setJoinMsg(subjectError?.message ?? t("The linked classroom could not be found.", "تعذر العثور على الفصل المرتبط."));
      return;
    }
    if (inCall && activeSubject?.id !== subject.id) {
      setJoinBusy(false);
      setJoinMsg(t("Please leave your current live class before joining the Ramadan class.", "يرجى مغادرة الفصل المباشر الحالي قبل دخول فصل رمضان."));
      return;
    }
    if (!inCall) joinClass(subject);
    setJoinBusy(false);
  };

  // Pull the latest approval status without signing in again.
  const refreshStatus = async () => {
    if (!cohort) return;
    const { data: r } = await (supabase as any).rpc("check_reading_class_registration", { p_cohort_id: cohort.id, p_code: code });
    if (r?.[0]) setRegStatus(r[0]);
  };

  const copyCode = () => { void navigator.clipboard?.writeText(code3); };

  if (loading) return <div dir={dir} className="mx-auto min-h-[55vh] w-full max-w-xl bg-[#F8F3E6] px-4 py-10 text-center"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-900"><BookOpen size={26} color="#FDE68A" /></div><h1 className="text-xl font-black text-emerald-950">{t("Quran Reading Class", "دورة تعلّم القراءة")}</h1><p className="mt-2 text-sm text-gray-600">{t("Read the Qur’an before Ramadan", "اقرأ القرآن قبل رمضان")}</p></div>;
  if (!cohort) return (
    <div dir={dir} className="mx-auto max-w-xl p-6 text-center">
      <BookOpen className="mx-auto mb-3" size={36} color="#064E3B" />
      <h1 className="text-xl font-black text-gray-900">{t("Quran Reading Class", "دورة تعلّم القراءة")}</h1>
      <p className="mt-2 text-sm text-gray-600">{error || t("Registration will open soon, in shā’ Allāh.", "سيُفتح التسجيل قريبًا بإذن الله.")}</p>
    </div>
  );


  const teacherHere = !!teacherAt && now - new Date(teacherAt).getTime() < 90 * 60_000;
  const workspace = (extra: { onBack?: () => void; footer?: ReactNode; teacherHere?: boolean }) => (
    <ClassLibrary cohortId={cohort.id} code={code} title={cohort.title} titleAr={cohort.title_ar} sessions={sessions} states={states}
      lang={lang} startMs={classStartMs} onJoin={() => void join()} joining={joinBusy} joinMsg={joinMsg} {...extra} />
  );
  if (staff) {
    if (showProgrammeSettings) return <ReadingClassManager settingsOnly onClose={() => setShowProgrammeSettings(false)} />;
    return workspace({ onBack, onSettings: () => setShowProgrammeSettings(true) });
  }

  // Visitors see the welcome first; the forms only appear after they tap a button.
  if (!regStatus) {
    return step === "register" || step === "signin" ? (
      <ProgrammeAccess mode={step} open={open} full={full} busy={busy} form={form} setForm={setForm}
        login={login} setLogin={setLogin} error={error} loginMsg={loginMsg} onRegister={register} onSignIn={signIn}
        onMode={(m) => goStep(m, true)} onBack={() => goStep(null)} />
    ) : (
      <ProgrammeWelcome title={t(cohort.title, cohort.title_ar || cohort.title)} now={now} open={open} full={full}
        placesLeft={seats ? Math.max(0, seats.capacity - seats.taken) : null} totalPlaces={seats?.capacity ?? null} deadlineMs={deadlineMs} startMs={classStartMs}
        live={!!live} onRegister={() => goStep("register")} onSignIn={() => goStep("signin")} />
    );
  }

  const approved = passed && regStatus.status === "approved";
  const card = "rounded-2xl border border-[#E9DFC4] bg-[#FFFDF7] p-4";
  const primary = "flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-900 px-4 text-sm font-bold text-[#FFF8E7] disabled:opacity-60";

  if (approved) {
    return <>{<ReadingPushButton popup cohortId={cohort.id} code={code} ar={lang === "ar"} />}{workspace({
      teacherHere,
      footer: (
        <div className="space-y-2 pt-3 text-center text-xs text-gray-500">
          <ReadingPushButton cohortId={cohort.id} code={code} ar={lang === "ar"} />
          <p>{regStatus.full_name} · <span className="font-mono font-bold text-emerald-900">{code3}</span></p>
          <p>{t("To sign in again, use this ID and the last 4 digits of your WhatsApp number.", "للدخول مرة أخرى استخدم هذا الرقم وآخر ٤ أرقام من الواتساب.")}</p>
          <button type="button" onClick={signOut} className="py-2 font-semibold underline">{t("Sign out", "تسجيل الخروج")}</button>
        </div>
      ),
    })}</>;
  }

  if (journeyActive) {
    return (
      <div dir={dir} className="mx-auto flex h-[calc(100dvh-4.5rem)] w-full max-w-2xl flex-col gap-2 overflow-hidden bg-[#F8F3E6] p-3">
        <div className="flex shrink-0 items-center justify-between gap-2 text-xs text-emerald-900">
          <span className="min-w-0 truncate font-bold">{regStatus.full_name}</span>
          <span className="shrink-0 font-mono">{code3}</span>
          <button type="button" onClick={signOut} className="shrink-0 underline">{t("Sign out", "خروج")}</button>
        </div>
        <ReadingPushButton popup cohortId={cohort.id} code={code} ar={lang === "ar"} />
        <div className="shrink-0"><ReadingPushButton cohortId={cohort.id} code={code} ar={lang === "ar"} /></div>
        <div className="min-h-0 flex-1 overflow-hidden"><LetterJourney stage={stage} progressKey={cohort.id + ":" + code} onPass={() => void passStage()} /></div>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      </div>
    );
  }

  return (
    <div dir={dir} className="min-h-[calc(100dvh-4.2rem)] bg-[#F8F3E6]">
      <div className="mx-auto w-full max-w-md space-y-3 px-4 py-6">
        <header className="text-center">
          <p className="text-xs font-bold uppercase tracking-[.16em] text-[#8a6a1f]">{t(cohort.title, cohort.title_ar || cohort.title)}</p>
          <h1 className="mt-2 font-serif text-2xl font-bold text-emerald-950">
            {regStatus.status === "rejected" ? t("Please contact us", "تواصل معنا") : t("Registration received", "تم استلام تسجيلك")}
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            {regStatus.status === "rejected" ? t("Your registration wasn't accepted.", "لم يتم قبول التسجيل.") : t("Waiting for admin confirmation. You will move to the waiting room automatically.", "بانتظار تأكيد المشرف. ستنتقل إلى غرفة الانتظار تلقائيًا.")}
          </p>
        </header>

        <section className={`${card} flex items-center justify-between gap-3`}>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-emerald-950">{regStatus.full_name}</p>
            <p className="text-xs text-gray-500">{t("Student ID", "الرقم التعريفي")} · <span className="font-mono font-bold text-emerald-900">{code3}</span></p>
          </div>
          <button type="button" onClick={copyCode} aria-label={t("Copy student ID", "نسخ الرقم")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E9DFC4] text-emerald-900"><Copy size={16} /></button>
        </section>

        <section className={`${card} space-y-3 text-center`}>
          {live ? <p className="font-bold text-emerald-900">{t("Class is live now", "الحصة مباشرة الآن")}</p>
            : classStartMs !== null && classStartMs > now ? <><p className="text-sm text-gray-600">{t("Classes begin in", "تبدأ الحصص بعد")}</p><LightCountdown targetMs={classStartMs} /></>
            : focus ? <p className="text-sm text-gray-700">{t("Next class", "الحصة القادمة")}: <strong>{fmtLagos(focus.starts_at, lang)}</strong></p>
            : <p className="text-sm text-gray-600">{t("The schedule will be announced soon.", "سيُعلن الجدول قريبًا.")}</p>}
        </section>

        {regStatus.status !== "rejected" && <ReadingPushButton popup cohortId={cohort.id} code={code} ar={lang === "ar"} />}
        {regStatus.status !== "rejected" && <ReadingPushButton cohortId={cohort.id} code={code} ar={lang === "ar"} />}

        <button type="button" onClick={() => void refreshStatus()} className={primary}>{t("Check my status", "تحقق من حالتي")}</button>
        <p className="text-center text-xs text-gray-500">{t("To sign in again, use your student ID and the last 4 digits of your WhatsApp number.", "للدخول مرة أخرى استخدم رقمك التعريفي وآخر ٤ أرقام من الواتساب.")}</p>
        <button type="button" onClick={signOut} className="block w-full py-2 text-center text-sm font-semibold text-gray-500 underline">{t("Sign out", "تسجيل الخروج")}</button>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      </div>
    </div>
  );
}
