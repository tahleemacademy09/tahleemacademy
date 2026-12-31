import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { BookOpen, CheckCircle2, Clock3, Copy, Info, Loader2, LogOut, Radio, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import ClassCountdown, { useNow } from "@/components/readingclass/ClassCountdown";
import LetterJourney from "@/components/readingclass/LetterJourney";
import ClassLibrary from "@/components/readingclass/ClassLibrary";
import { JOIN_OPENS_MIN_BEFORE, fmtLagos, fmtLocal, sessionStates } from "@/lib/readingClass";

type Cohort = { id: string; title: string; title_ar: string | null; description: string | null; description_ar: string | null; status: string; capacity: number | null; subject_id: string | null; starts_on: string | null };
type Session = { id: string; session_number: number; title: string; title_ar: string | null; topic: string | null; topic_ar: string | null; starts_at: string; duration_minutes: number; has_link: boolean };

const input = "h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-emerald-600";
const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white disabled:opacity-50";
const keyFor = (id: string) => `reading-class-code:${id}`;
const readCode = (id: string) => { try { return localStorage.getItem(keyFor(id)) || ""; } catch { return ""; } };
const saveCode = (id: string, code: string) => { try { localStorage.setItem(keyFor(id), code); } catch { /* storage unavailable */ } };

export default function ReadingClass() {
  const { t, dir, language } = useLanguage();
  const { user } = useAuth();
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
  const [joinSession, setJoinSession] = useState<Session | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [joinBusy, setJoinBusy] = useState(false);
  const [showClassWorkspace, setShowClassWorkspace] = useState(false);
  const [showProcess, setShowProcess] = useState(false);
  const [authTab, setAuthTab] = useState<"register" | "signin">("register");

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
        const saved = readCode(c.id);
        if (saved) {
          setCode(saved);
          const { data: r } = await (supabase as any).rpc("check_reading_class_registration", { p_cohort_id: c.id, p_code: saved });
          if (r?.[0]) setRegStatus(r[0]);
        }
      }
      setLoading(false);
    })();
  }, []);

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
  };

  const signOut = () => { if (cohort) saveCode(cohort.id, ""); setCode(""); setRegStatus(null); setLogin({ id: "", last4: "" }); };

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
  };

  const join = async (s: Session) => {
    setJoinMsg("");
    setJoinCode("");
    setJoinSession(s);
  };

  const confirmJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (!cohort || !joinSession || joinBusy) return;
    setJoinBusy(true);
    setJoinMsg("");
    const entered = joinCode.trim().toUpperCase();
    const { data: verified, error: verifyError } = await (supabase as any).rpc("check_reading_class_registration", {
      p_cohort_id: cohort.id, p_code: entered,
    });
    const student = verified?.[0];
    if (verifyError || !student || student.status !== "approved" || Number(student.stage) < 6) {
      setJoinBusy(false);
      setJoinMsg(t("That access code is incorrect or is not approved for class entry.", "رمز الدخول غير صحيح أو لم تتم الموافقة عليه لدخول الحصة."));
      return;
    }
    const { data, error: linkError } = await (supabase as any).rpc("get_reading_class_join_url", {
      p_session_id: joinSession.id, p_code: entered,
    });
    setJoinBusy(false);
    if (linkError || !data) {
      setJoinMsg(t("The class link isn't available yet. Please try again when the session opens.", "رابط الحصة غير متاح الآن. حاول مرة أخرى عند بدء الحصة."));
      return;
    }
    setJoinSession(null);
    const destination = new URL(data as string, window.location.origin);
    destination.searchParams.set("name", student.full_name);
    window.open(destination.toString(), "_blank", "noopener");
  };

  const copyCode = () => { void navigator.clipboard?.writeText(code3); };

  if (loading) return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="animate-spin" color="#064E3B" /></div>;
  if (!cohort) return (
    <div dir={dir} className="mx-auto max-w-xl p-6 text-center">
      <BookOpen className="mx-auto mb-3" size={36} color="#064E3B" />
      <h1 className="text-xl font-black text-gray-900">{t("Quran Reading Class", "دورة تعلّم القراءة")}</h1>
      <p className="mt-2 text-sm text-gray-600">{error || t("Registration will open soon, in shā’ Allāh.", "سيُفتح التسجيل قريبًا بإذن الله.")}</p>
    </div>
  );

  const labels: [string, string, string, string] = [t("Days", "أيام"), t("Hours", "ساعات"), t("Min", "دقائق"), t("Sec", "ثوان")];
  const canJoin = (s: Session, st: string) => s.has_link && (st === "live" || (st === "next" && new Date(s.starts_at).getTime() - now <= JOIN_OPENS_MIN_BEFORE * 60_000));

  if (showClassWorkspace && passed && regStatus?.status === "approved") {
    return (
      <div dir={dir} className="fixed inset-0 z-[90] overflow-y-auto bg-[#f7f6f1]">
        <div className="sticky top-0 z-10 flex min-h-14 items-center gap-3 border-b border-emerald-900/10 bg-white px-4 shadow-sm">
          <button type="button" onClick={() => setShowClassWorkspace(false)} className="inline-flex min-h-10 items-center gap-2 rounded-full bg-emerald-50 px-4 text-sm font-bold text-emerald-900">← {t("Back", "رجوع")}</button>
          <span className="flex-1 text-center text-sm font-black text-emerald-950">{t("Quran Reading Class", "دورة القراءة القرآنية")}</span>
          <span className="w-12" />
        </div>
        <main className="mx-auto min-h-[calc(100dvh-3.5rem)] w-full max-w-3xl p-3 sm:p-5">
          <ClassLibrary cohortId={cohort.id} code={code} sessions={sessions} states={states} lang={lang} onJoin={(s) => void join(s)} canJoin={(s, st) => canJoin(s, st) && !!code && regStatus.status === "approved" && passed} joinMsg={joinMsg} />
        </main>
        {joinSession && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="join-class-title">
            <form onSubmit={confirmJoin} className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
              <div className="text-center">
                <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-800"><Radio size={22}/></div>
                <h2 id="join-class-title" className="text-lg font-black text-emerald-950">{t("Enter your class access code", "أدخل رمز دخول الحصة")}</h2>
                <p className="mt-1 text-xs text-gray-500">{t("Use the access code given when you registered. Your registered name will be used to identify your place.", "استخدم رمز الدخول الذي حصلت عليه عند التسجيل. سيُستخدم اسمك المسجل للتعرّف على مقعدك.")}</p>
              </div>
              <input autoFocus required autoCapitalize="characters" className={input} placeholder="TAH-RAM-001" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} />
              {joinMsg && <p role="alert" className="text-sm text-rose-700">{joinMsg}</p>}
              <div className="flex gap-2">
                <button type="button" onClick={() => { setJoinSession(null); setJoinMsg(""); }} className="min-h-11 flex-1 rounded-xl border border-gray-200 px-3 text-sm font-bold text-gray-700">{t("Cancel", "إلغاء")}</button>
                <button type="submit" disabled={joinBusy || !joinCode.trim()} className={`${btn} flex-1`}>{joinBusy ? <Loader2 size={16} className="animate-spin"/> : t("Verify & join", "تحقق وانضم")}</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  return (
    <div dir={dir} className={`mx-auto flex w-full max-w-2xl flex-col gap-2 p-2 ${journeyActive ? "h-[calc(100dvh-4.5rem)] overflow-hidden" : "min-h-0 space-y-3 pb-8"}`}>
      {!journeyActive && <section className="overflow-hidden rounded-2xl p-4 text-white shadow-sm" style={{ background: "linear-gradient(160deg,#052e16,#14532d)" }}>
        <span className="inline-block rounded-full bg-amber-200 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-950">
          {t("Before Ramadan", "قبل رمضان")}
        </span>
        <h1 className="mt-2 text-xl font-black leading-snug">{t(cohort.title, cohort.title_ar || cohort.title)}</h1>
        {(cohort.description || cohort.description_ar) && <p className="mt-2 text-sm leading-relaxed text-white/85">{t(cohort.description || "", cohort.description_ar || cohort.description || "")}</p>}
        {seats && cohort.status === "open" && !regStatus && (
          <div className="mt-4 rounded-2xl bg-black/25 p-3 text-center">
            <p className="font-black">{open ? t(`${seats.capacity - seats.taken} of ${seats.capacity} places left`, `بقي ${seats.capacity - seats.taken} من ${seats.capacity}`) : t("Registration is closed", "التسجيل مغلق")}</p>
            {open && deadlineMs && <><p className="my-2 text-sm">{t("Registration closes in", "يُغلق التسجيل بعد")}</p><ClassCountdown targetMs={deadlineMs} labels={labels} /></>}
          </div>
        )}
        <div className="mt-3">
          {live && regStatus?.status === "approved" && passed ? (
            <button type="button" onClick={() => setShowClassWorkspace(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 py-4 text-lg font-black text-emerald-950 shadow-lg shadow-amber-900/20">
              <BookOpen size={20} /> {t("Start Class", "ابدأ الحصة")}
            </button>
          ) : live ? (
            <p className="flex items-center justify-center gap-2 rounded-2xl bg-rose-500/90 py-4 text-lg font-black"><Radio size={20} /> {t("Class is live now", "الحصة مباشرة الآن")}</p>
          ) : classStartMs !== null ? (
            <>
              <p className="mb-2 text-center text-sm font-semibold text-emerald-100">
                {t("Classes start in", "تبدأ الحصص بعد")}
              </p>
              <ClassCountdown targetMs={classStartMs} labels={labels} />
            </>
          ) : sessions.length ? (
            <p className="py-3 text-center font-bold">{t("This class has finished. Jazākum Allāhu khayran!", "انتهت الدورة. جزاكم الله خيرًا!")}</p>
          ) : (
            <p className="py-3 text-center font-bold">{t("The schedule will be announced soon.", "سيُعلن الجدول قريبًا.")}</p>
          )}
        </div>
      </section>}
      {!regStatus && !journeyActive && (
        <a href="#reading-class-registration" className="group flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-white p-4 shadow-sm transition hover:border-amber-500 hover:shadow-md">
          <span className="min-w-0">
            <span className="block text-[11px] font-extrabold uppercase tracking-wider text-amber-700">{t("Your next step", "خطوتك التالية")}</span>
            <span className="mt-1 block text-base font-black text-emerald-950">{t("Register for the Ramadan programme", "سجّل في برنامج رمضان")}</span>
            <span className="mt-1 block text-xs text-gray-500">{t("Create your registration or sign in to continue.", "أنشئ تسجيلك أو سجّل الدخول للمتابعة.")}</span>
          </span>
          <span className="shrink-0 rounded-xl bg-emerald-900 px-4 py-3 text-sm font-extrabold text-white">{t("Register / Sign up", "التسجيل / إنشاء حساب")}</span>
        </a>
      )}

      {journeyActive && (
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
          <span className="min-w-0 truncate">{regStatus?.full_name}</span>
          <span className="shrink-0 font-mono">{code3}</span>
          <button type="button" onClick={signOut} className="shrink-0 underline">{t("Sign out", "خروج")}</button>
        </div>
      )}
      {journeyActive ? null : code && regStatus ? (
        <section className="rounded-2xl border border-emerald-900/10 bg-white p-3 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-900"><CheckCircle2 size={18} /> {t("You're registered", "تم تسجيلك")}, {regStatus.full_name}</div>
          <p className="mt-1 text-sm text-gray-600">
            {regStatus.status === "approved" ? t("Your place is confirmed.", "تم تأكيد مقعدك.")
              : regStatus.status === "pending" ? t("Awaiting approval. We'll contact you.", "بانتظار الموافقة وسنتواصل معك.")
              : t("Your registration wasn't accepted. Please contact us.", "لم يتم قبول التسجيل. تواصل معنا.")}
          </p>
          <div className="mt-2 flex items-center justify-between rounded-xl bg-emerald-50 px-3 py-2">
            <div><div className="text-[11px] font-bold uppercase text-emerald-800">{t("Your access code", "رمز الدخول")}</div><div className="font-mono text-lg font-black tracking-widest text-emerald-950">{code3}</div></div>
            <button type="button" onClick={copyCode} className="inline-flex h-10 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-3 text-xs font-bold text-emerald-900"><Copy size={14} /> {t("Copy", "نسخ")}</button>
          </div>
          <button type="button" onClick={signOut} className="mt-3 flex min-h-14 w-full items-center justify-center gap-3 rounded-xl border-2 border-emerald-950 bg-emerald-950 px-4 py-3 text-base font-black text-white shadow-md transition-all hover:bg-emerald-900 active:scale-[0.99]"><LogOut size={19} strokeWidth={3} />{t("SIGN OUT", "تسجيل الخروج")}</button>
          <p className="mt-2 text-xs text-gray-500">{t("This is your student ID. Use it with the last 4 digits of your WhatsApp number to sign in.", "هذا رقمك التعريفي. ادخل به مع آخر ٤ أرقام من الواتساب.")}</p>
          {passed && user && regStatus.status === "approved" && cohort.subject_id && (
            <Link to={`/student/subjects/${cohort.subject_id}`}
              className="mt-4 flex min-h-11 items-center justify-center rounded-xl bg-emerald-800 px-4 text-sm font-bold text-white">
              {t("Open your class workspace", "افتح مساحة الدورة")}
            </Link>
          )}
        </section>
      ) : (
        <>
          <section id="reading-class-registration" className="space-y-4 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-sm">
          <div className="space-y-2">
            <button type="button" aria-expanded={showProcess} onClick={() => setShowProcess((v) => !v)}
              className="flex min-h-10 w-full items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-left text-sm font-bold text-emerald-900">
              <Info size={18} />
              <span className="flex-1">{t("How registration and joining the class work", "كيف يتم التسجيل والانضمام إلى الدورة")}</span>
              <span aria-hidden="true">{showProcess ? "−" : "+"}</span>
            </button>
            {showProcess && (
              <div className="rounded-xl border border-emerald-100 bg-white p-3 text-sm text-gray-700">
                <ol className="list-decimal space-y-2 pl-5" dir="ltr">
                  <li>{t("Fill in the registration form with your full name and WhatsApp number, including the country code. Choose your reading level and preferred class time. Email and notes are optional.", "املأ نموذج التسجيل باسمك الكامل ورقم الواتساب مع رمز الدولة، وحدد مستواك ووقت الحصة المناسب. البريد الإلكتروني والملاحظات اختياريان.")}</li>
                  <li>{t("After registering, keep your student access code safe. You will need it to sign in again, together with the last four digits of your WhatsApp number.", "بعد التسجيل، احتفظ برمز دخولك. ستحتاج إليه لتسجيل الدخول مرة أخرى مع آخر أربعة أرقام من رقم الواتساب.")}</li>
                  <li>{t("Complete the six learning and assessment stages in order. Study the letters and their connected forms, then answer the short exercises. Pass each stage to unlock the next one.", "أكمل المراحل التعليمية والاختبارات الست بالترتيب. تعلّم الحروف وأشكالها عند الاتصال، ثم أجب عن التمارين القصيرة. اجتز كل مرحلة للانتقال إلى التالية.")}</li>
                  <li>{t("When all six stages are completed, you will reach the waiting room. The academy will review your registration and confirm your place.", "بعد إكمال المراحل الست، ستصل إلى غرفة الانتظار. ستراجع الأكاديمية تسجيلك وتؤكد مقعدك.")}</li>
                  <li>{t("Once approved, open your class workspace to access the learning materials and class information. Join live lessons using the available class link when the session opens.", "بعد الموافقة، افتح مساحة الدورة للوصول إلى المواد التعليمية ومعلومات الحصص. انضم إلى الدروس المباشرة عبر الرابط المتاح عند فتح الحصة.")}</li>
                </ol>
                <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs font-medium text-amber-900">
                  {t("Important: completing the six stages is required, but your place is confirmed only after the academy approves your registration.", "تنبيه: إكمال المراحل الست مطلوب، لكن تأكيد مقعدك يكون بعد موافقة الأكاديمية على تسجيلك.")}
                </p>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 rounded-xl bg-gray-100 p-1" role="tablist" aria-label={t("Account access", "الوصول إلى الحساب")}>
            <button type="button" role="tab" aria-selected={authTab === "register"} onClick={() => setAuthTab("register")}
              className={`min-h-10 rounded-lg px-3 text-sm font-bold transition-colors ${authTab === "register" ? "bg-emerald-800 text-white shadow-sm" : "text-gray-600"}`}>
              {t("Register", "التسجيل")}
            </button>
            <button type="button" role="tab" aria-selected={authTab === "signin"} onClick={() => setAuthTab("signin")}
              className={`min-h-10 rounded-lg px-3 text-sm font-bold transition-colors ${authTab === "signin" ? "bg-emerald-800 text-white shadow-sm" : "text-gray-600"}`}>
              {t("Sign in", "تسجيل الدخول")}
            </button>
          </div>
          {authTab === "signin" ? (
            <form onSubmit={signIn} className="space-y-3" role="tabpanel">
              <h2 className="font-black text-gray-900">{t("Already registered? Sign in", "مسجّل من قبل؟ ادخل")}</h2>
              <input className={input} required autoCapitalize="characters" placeholder="TAH-RAM-001" value={login.id} onChange={(e) => setLogin({ ...login, id: e.target.value })} />
              <input className={input} required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder={t("Last 4 digits of your WhatsApp number", "آخر ٤ أرقام من الواتساب")} value={login.last4} onChange={(e) => setLogin({ ...login, last4: e.target.value })} />
              {loginMsg && <p role="alert" className="text-sm text-rose-700">{loginMsg}</p>}
              <button className={`${btn} w-full`} disabled={busy}>{t("Sign in", "دخول")}</button>
            </form>
          ) : open ? (
            <form onSubmit={register} className="space-y-3" role="tabpanel">
              <h2 className="flex items-center gap-2 font-black text-gray-900"><Users size={18} color="#064E3B" /> {t("Register", "سجّل الآن")}</h2>
              <input className={input} required minLength={2} placeholder={t("Full name", "الاسم الكامل")} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              <input className={input} required inputMode="tel" placeholder={t("WhatsApp number (with country code)", "رقم الواتساب (مع رمز الدولة)")} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <input className={input} type="email" placeholder={t("Email (optional)", "البريد الإلكتروني (اختياري)")} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <select className={input} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
                <option value="beginner">{t("I can't read Arabic yet", "لا أقرأ العربية بعد")}</option>
                <option value="knows_letters">{t("I know the letters", "أعرف الحروف")}</option>
                <option value="slow_reader">{t("I read slowly and want to improve", "أقرأ ببطء وأريد التحسّن")}</option>
              </select>
              <select className={input} value={form.preferred_slot} onChange={(e) => setForm({ ...form, preferred_slot: e.target.value })}>
                <option value="fajr">{t("Best time: after Fajr", "الوقت الأنسب: بعد الفجر")}</option>
                <option value="morning">{t("Best time: morning", "الوقت الأنسب: الصباح")}</option>
                <option value="afternoon">{t("Best time: afternoon", "الوقت الأنسب: بعد الظهر")}</option>
                <option value="evening">{t("Best time: evening", "الوقت الأنسب: المساء")}</option>
                <option value="night">{t("Best time: night", "الوقت الأنسب: الليل")}</option>
              </select>
              <textarea className="min-h-20 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-emerald-600" maxLength={500} placeholder={t("Anything we should know? (optional)", "هل من ملاحظات؟ (اختياري)")} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
              <button className={`${btn} w-full`} disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : t("Register for the class", "سجّل في الدورة")}</button>
            </form>
          ) : (
            <p className="rounded-xl bg-amber-50 p-3 text-center text-sm font-semibold text-amber-900">
              {full ? t("All places are taken.", "اكتمل العدد.") : t("Registration is closed.", "التسجيل مغلق.")}
            </p>
          )}
          </section>
        </>
      )}

      {journeyActive && <div className="min-h-0 flex-1 overflow-hidden"><LetterJourney stage={stage} progressKey={cohort.id + ":" + code} onPass={() => void passStage()} /></div>}
      {regStatus && error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {passed && regStatus.status !== "approved" && <h2 className="text-base font-bold text-emerald-900">{t("Welcome to the waiting room", "أهلًا بك في غرفة الانتظار")}</h2>}
      {joinSession && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="join-class-title">
          <form onSubmit={confirmJoin} className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
            <div className="text-center">
              <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-800"><Radio size={22}/></div>
              <h2 id="join-class-title" className="text-lg font-black text-emerald-950">{t("Enter your class access code", "أدخل رمز دخول الحصة")}</h2>
              <p className="mt-1 text-xs text-gray-500">{t("Use the access code given when you registered. Your registered name will be used to identify your place.", "استخدم رمز الدخول الذي حصلت عليه عند التسجيل. سيُستخدم اسمك المسجل للتعرّف على مقعدك.")}</p>
            </div>
            <input autoFocus required autoCapitalize="characters" className={input} placeholder="TAH-RAM-001" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} />
            {joinMsg && <p role="alert" className="text-sm text-rose-700">{joinMsg}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => { setJoinSession(null); setJoinMsg(""); }} className="min-h-11 flex-1 rounded-xl border border-gray-200 px-3 text-sm font-bold text-gray-700">{t("Cancel", "إلغاء")}</button>
              <button type="submit" disabled={joinBusy || !joinCode.trim()} className={`${btn} flex-1`}>{joinBusy ? <Loader2 size={16} className="animate-spin"/> : t("Verify & join", "تحقق وانضم")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
