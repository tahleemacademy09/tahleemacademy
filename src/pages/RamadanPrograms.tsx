import { lazy, Suspense, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Moon, Sparkles, BookOpen, Users, Mic, Loader2, EyeOff, FileAudio, Map as MapIcon, CalendarDays, Trophy, GraduationCap, ArrowLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";

// Loaded only for admins, so other roles never download the tools.
const RecitationReveal = lazy(() => import("@/components/ramadan/RecitationReveal"));
const RecitationChecker = lazy(() => import("@/components/ramadan/RecitationChecker"));
const RamadanJourney = lazy(() => import("@/components/ramadan/RamadanJourney"));
const RamadanProgrammeManager = lazy(() => import("@/components/ramadan/RamadanProgrammeManager"));
const RamadanParticipantExperience = lazy(() => import("@/components/ramadan/RamadanParticipantExperience"));
const RamadanJourneyAdmin = lazy(() => import("@/components/ramadan/RamadanJourneyAdmin"));
const ReadingClass = lazy(() => import("@/pages/ReadingClass"));
const ReadingClassManager = lazy(() => import("@/components/readingclass/ReadingClassManager"));

/** Flip to true to open the Journey to every student (admins always see it). */
const JOURNEY_PUBLIC = false;

/** "Coming soon" screen shown to everyone except admins. */
function ComingSoon() {
  const { t, dir } = useLanguage();
  const items = [
    { icon: BookOpen, en: "Qur'an recitation & khatm plans", ar: "خطط التلاوة والختمة" },
    { icon: Mic,      en: "Daily Taraweeh-style revision",   ar: "مراجعة يومية" },
    { icon: Users,    en: "Group circles with your teachers", ar: "حلقات جماعية مع المعلمين" },
    { icon: Sparkles, en: "Daily reminders & challenges",    ar: "تذكيرات وتحديات يومية" },
  ];
  return (
    <div dir={dir} className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center p-4">
      <div className="w-full overflow-hidden rounded-3xl border shadow-sm"
        style={{ background: "linear-gradient(160deg,#052e16,#14532d)", borderColor: "rgba(255,255,255,.12)" }}>
        <div className="px-6 pb-6 pt-8 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl"
            style={{ background: "rgba(255,255,255,.14)" }}>
            <Moon size={32} color="#fde68a" />
          </div>
          <span className="inline-block rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider"
            style={{ background: "#fde68a", color: "#422006" }}>
            {t("Coming soon", "قريبًا")}
          </span>
          <h1 className="mt-3 text-2xl font-black text-white">{t("Ramadan Programs", "برامج رمضان")}</h1>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: "rgba(255,255,255,.88)" }}>
            {t("We are preparing special programs for the blessed month. Stay tuned, in shā’ Allāh.",
               "نعمل على إعداد برامج خاصة للشهر الكريم. ترقّبوها قريبًا بإذن الله.")}
          </p>
        </div>
        <ul className="space-y-2 px-5 pb-7">
          {items.map(({ icon: Icon, en, ar }) => (
            <li key={en} className="flex items-center gap-3 rounded-xl px-4 py-3"
              style={{ background: "rgba(0,0,0,.25)", border: "1px solid rgba(255,255,255,.12)" }}>
              <Icon size={18} color="#bbf7d0" className="shrink-0" />
              <span className="text-sm font-semibold text-white">{t(en, ar)}</span>
            </li>
          ))}
        </ul>
        <div className="px-5 pb-7">
          <Link to="/reading-class"
            className="flex min-h-12 items-center justify-center gap-2 rounded-xl text-sm font-black"
            style={{ background: "#fde68a", color: "#422006" }}>
            <GraduationCap size={18} /> {t("Join the Quran reading class", "سجّل في دورة تعلّم القراءة")}
          </Link>
        </div>
      </div>
    </div>
  );
}

const Spinner = () => (
  <div className="flex min-h-[40vh] items-center justify-center">
    <Loader2 className="animate-spin" size={28} color="#064E3B" />
  </div>
);

type View = "home" | "classroom" | "journey" | "manager" | "content" | "reveal" | "check";

/** Two big cards (pre-Ramadan class, Ramadan journey); the older admin tools sit in a small row underneath. */
function AdminTools() {
  const { t, dir } = useLanguage();
  const navigate = useNavigate();
  const [view, setView] = useState<View>("home");
  const [classSettingsOpen, setClassSettingsOpen] = useState(false);
  const cards = [
    { id: "classroom" as const, icon: GraduationCap, en: "Pre-Ramadan Basic Class", ar: "دورة القراءة قبل رمضان", tagEn: "Classroom", tagAr: "الفصل",
      subEn: "Classroom, schedule, lessons and programme settings in one place", subAr: "الفصل والجدول والدروس وإعدادات البرنامج في مكان واحد", bg: "linear-gradient(150deg,#0f2d1f,#1a4731)" },
    { id: "journey" as const, icon: MapIcon, en: "Ramadan Journey", ar: "رحلة رمضان", tagEn: "30 days", tagAr: "٣٠ يومًا",
      subEn: "Story, Qur'an, hadith & mutun — with a class every 3 days", subAr: "قصة وقرآن وحديث ومتون — وحصة كل ٣ أيام", bg: "linear-gradient(150deg,#0a2f3a 0%,#0e4a45 60%,#14634f 100%)" },
  ];
  const more = [
    { id: "content" as const, icon: BookOpen, en: "Memorisation Content", ar: "محتوى الحفظ", dEn: "Edit what each day memorises", dAr: "عدّل ما يُحفظ كل يوم" },
    { id: "manager" as const, icon: CalendarDays, en: "Programme Manager", ar: "إدارة البرنامج", dEn: "Schedule, groups & progress", dAr: "الجدول والمجموعات والتقدم" },
    { id: "reveal" as const, icon: EyeOff, en: "Read & Reveal", ar: "اقرأ وستظهر", dEn: "Practise reciting from memory", dAr: "تدرّب على التسميع من الحفظ" },
    { id: "check" as const, icon: FileAudio, en: "Recording Check", ar: "فحص التسجيل", dEn: "Check a recitation recording", dAr: "افحص تسجيل تلاوة" },
  ];
  const labels: Record<View, [string, string]> = {
    home: ["", ""], classroom: ["", ""], journey: ["Ramadan Journey", "رحلة رمضان"],
    content: ["Memorisation Content", "محتوى الحفظ"], manager: ["Programme Manager", "إدارة البرنامج"], reveal: ["Read & Reveal", "اقرأ وستظهر"], check: ["Recording Check", "فحص التسجيل"],
  };
  return (
    <div dir={dir}>
      {view === "home" ? (
        <div className="mx-auto max-w-2xl px-4 pb-24 pt-5">
          <header className="mb-5">
            <p className="text-[11px] font-extrabold uppercase tracking-[.16em]" style={{ color: "#a9731a" }}>{t("Admin", "المشرف")}</p>
            <h1 className="mt-1 text-[28px] font-bold leading-tight" style={{ color: "#12372a", fontFamily: "'Playfair Display','Fraunces',Georgia,serif" }}>{t("Ramadan Programmes", "برامج رمضان")}</h1>
            <p className="mt-1 text-[13px] text-gray-500">{t("Run the classes, the 30-day journey and your teaching tools.", "أدِر الدورات ورحلة الثلاثين يومًا وأدوات التدريس.")}</p>
          </header>

          <div className="space-y-3">
            {cards.map(({ id, icon: Icon, en, ar, tagEn, tagAr, subEn, subAr, bg }) => (
              <button key={id} onClick={() => setView(id)} className="group relative flex w-full items-center gap-4 overflow-hidden rounded-3xl p-5 text-start text-white transition active:scale-[0.99]" style={{ background: bg, boxShadow: "0 12px 28px rgba(6,60,40,.25)" }}>
                <span aria-hidden className="pointer-events-none absolute -end-8 -top-10 h-36 w-36 rounded-full" style={{ border: "22px solid rgba(253,230,138,.09)" }} />
                <span className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl" style={{ background: "rgba(255,255,255,.14)", border: "1px solid rgba(255,255,255,.18)" }}><Icon size={27} color="#fde68a" /></span>
                <span className="relative min-w-0 flex-1">
                  <span className="inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider" style={{ background: "rgba(253,230,138,.2)", color: "#fde68a" }}>{t(tagEn, tagAr)}</span>
                  <span className="mt-1 block text-[19px] font-black leading-tight">{t(en, ar)}</span>
                  <span className="mt-1 block text-[12.5px] leading-snug" style={{ color: "rgba(255,255,255,.78)" }}>{t(subEn, subAr)}</span>
                </span>
                <ChevronRight size={20} className="relative shrink-0 opacity-70" style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} />
              </button>
            ))}
          </div>

          <div className="mb-2 mt-7 flex items-center gap-3">
            <p className="text-[11px] font-extrabold uppercase tracking-[.16em] text-gray-500">{t("Admin tools", "أدوات المشرف")}</p>
            <span className="h-px flex-1 bg-gray-200" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {more.map(({ id, icon: Icon, en, ar, dEn, dAr }) => (
              <button key={id} onClick={() => setView(id)} className="flex flex-col items-start gap-2.5 rounded-2xl border bg-white p-4 text-start shadow-sm transition active:scale-[0.98]" style={{ borderColor: "#e7dfc8" }}>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: "#e8f1ea" }}><Icon size={19} color="#14452f" /></span>
                <span>
                  <span className="block text-[14.5px] font-extrabold leading-tight text-gray-900">{t(en, ar)}</span>
                  <span className="mt-0.5 block text-[11.5px] leading-snug text-gray-500">{t(dEn, dAr)}</span>
                </span>
              </button>
            ))}
          </div>

          <button type="button" onClick={() => navigate("/musabaqah/general")} className="mt-3 flex w-full items-center gap-3 rounded-2xl border bg-white p-4 text-start shadow-sm transition active:scale-[0.99]" style={{ borderColor: "#e7dfc8" }}>
            <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: "#fdf1d3" }}><Trophy size={19} color="#a9731a" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14.5px] font-extrabold leading-tight text-gray-900">{t("Competition Manager", "إدارة المسابقات")}</span>
              <span className="mt-0.5 block text-[11.5px] text-gray-500">{t("Musabaqah events, judges & results", "فعاليات المسابقة والحكام والنتائج")}</span>
            </span>
            <ChevronRight size={18} className="text-gray-400" style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} />
          </button>
        </div>
      ) : view === "classroom" ? (
        <div dir={dir} className="mx-auto max-w-2xl px-2.5 pb-6 pt-2">
          <header className="sticky top-0 z-20 mb-2 flex items-center justify-between gap-3 rounded-xl border border-emerald-900/10 bg-[#fffdf7]/95 px-3 py-2 shadow-sm backdrop-blur">
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-emerald-950">{t("Pre-Ramadan Basic Class", "دورة القراءة الأساسية قبل رمضان")}</p>
              <p className="text-[11px] text-gray-500">{t("Classroom", "الفصل الدراسي")}</p>
            </div>
            <button type="button" onClick={() => setClassSettingsOpen(true)}
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3 text-xs font-bold text-emerald-900 shadow-sm">
              <CalendarDays size={15} /> {t("Settings", "الإعدادات")}
            </button>
          </header>
          <Suspense fallback={<Spinner />}>
            <ReadingClass staff onBack={() => setView("home")} />
            {classSettingsOpen && (
              <div className="fixed inset-0 z-[100] overflow-y-auto bg-black/40 p-2.5" role="dialog" aria-modal="true" aria-label={t("Pre-Ramadan Basic Class settings", "إعدادات دورة القراءة قبل رمضان")}>
                <div className="mx-auto min-h-full max-w-2xl rounded-2xl bg-[#f8faf7] py-2 shadow-2xl">
                  <ReadingClassManager settingsOnly onClose={() => setClassSettingsOpen(false)} />
                </div>
              </div>
            )}
          </Suspense>
        </div>
      ) : (
        <>
          {(
            <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 pt-4">
              <button onClick={() => setView("home")} className="inline-flex h-10 items-center gap-1.5 rounded-full border bg-white px-3.5 text-sm font-bold text-gray-800 shadow-sm" style={{ borderColor: "#e7dfc8" }}>
                <ArrowLeft size={16} style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} /> {t("Back", "رجوع")}
              </button>
              <span className="truncate text-[17px] font-bold" style={{ color: "#12372a", fontFamily: "'Playfair Display','Fraunces',Georgia,serif" }}>{t(labels[view][0], labels[view][1])}</span>
            </div>
          )}
          <Suspense fallback={<Spinner />}>
            {view === "journey" ? <RamadanJourney /> : view === "content" ? <RamadanJourneyAdmin />
              : view === "manager" ? <RamadanProgrammeManager /> : view === "reveal" ? <RecitationReveal /> : <RecitationChecker />}
          </Suspense>
        </>
      )}
    </div>
  );
}

/** Ramadan Live — public-facing placeholder stays closed until the rebuilt programme passes testing. */
export default function RamadanPrograms() {
  const { loading, hasRole } = useAuth();
  if (loading) return <Spinner />;
  if (!hasRole("admin")) {
    // Public visitors land directly on the programme countdown and its
    // dedicated registration/sign-up experience. Admin tools remain private.
    return <Suspense fallback={<Spinner />}><ReadingClass /></Suspense>;
  }
  return <AdminTools />;
}
