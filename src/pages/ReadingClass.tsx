import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { BookOpen, CheckCircle2, Copy, Loader2, LogOut, Radio } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import ClassCountdown, { useNow } from "@/components/readingclass/ClassCountdown";
import LetterJourney from "@/components/readingclass/LetterJourney";
import { ProgrammeAccess, ProgrammeWelcome } from "@/components/readingclass/ProgrammeEntry";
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
    goStep(null, true);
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
    goStep(null, true);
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

  // Visitors see the welcome first; the forms only appear after they tap a button.
  if (!regStatus) {
    return step === "register" || step === "signin" ? (
      <ProgrammeAccess mode={step} open={open} full={full} busy={busy} form={form} setForm={setForm}
        login={login} setLogin={setLogin} error={error} loginMsg={loginMsg} onRegister={register} onSignIn={signIn}
        onMode={(m) => goStep(m, true)} onBack={() => goStep(null)} />
    ) : (
      <ProgrammeWelcome title={t(cohort.title, cohort.title_ar || cohort.title)} now={now} open={open} full={full}
        placesLeft={seats ? Math.max(0, seats.capacity - seats.taken) : null} deadlineMs={deadlineMs} startMs={classStartMs}
        live={!!live} onRegister={() => goStep("register")} onSignIn={() => goStep("signin")} />
    );
  }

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
      ) : null}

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
