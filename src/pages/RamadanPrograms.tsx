import { lazy, Suspense, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Moon, Sparkles, BookOpen, Users, Mic, Loader2, EyeOff, FileAudio, Map as MapIcon, CalendarDays, Trophy, GraduationCap, ArrowLeft } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";

// Loaded only for admins, so other roles never download the tools.
const RecitationReveal = lazy(() => import("@/components/ramadan/RecitationReveal"));
const RecitationChecker = lazy(() => import("@/components/ramadan/RecitationChecker"));
const RamadanJourney = lazy(() => import("@/components/ramadan/RamadanJourney"));
const RamadanProgrammeManager = lazy(() => import("@/components/ramadan/RamadanProgrammeManager"));
const RamadanParticipantExperience = lazy(() => import("@/components/ramadan/RamadanParticipantExperience"));
const RamadanJourneyAdmin = lazy(() => import("@/components/ramadan/RamadanJourneyAdmin"));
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

type View = "home" | "reading" | "journey" | "manager" | "content" | "reveal" | "check";

/** Two big cards (pre-Ramadan class, Ramadan journey); the older admin tools sit in a small row underneath. */
function AdminTools() {
  const { t, dir } = useLanguage();
  const navigate = useNavigate();
  const [view, setView] = useState<View>("home");
  const cards = [
    { id: "reading" as const, icon: GraduationCap, en: "Pre-Ramadan Basic Class", ar: "دورة القراءة قبل رمضان",
      subEn: "Learn to read the Qur'an before the month starts", subAr: "تعلّم قراءة القرآن قبل بدء الشهر", bg: "linear-gradient(160deg,#052e16,#14532d)" },
    { id: "journey" as const, icon: MapIcon, en: "Ramadan Journey", ar: "رحلة رمضان",
      subEn: "30 days: story, Qur'an, hadith & mutun — with a class every 3 days", subAr: "٣٠ يومًا: قصة وقرآن وحديث ومتون — وحصة كل ٣ أيام", bg: "linear-gradient(160deg,#0c3a2a,#10513a)" },
  ];
  const more = [
    { id: "content" as const, icon: BookOpen, en: "Memorisation Content", ar: "محتوى الحفظ" },
    { id: "manager" as const, icon: CalendarDays, en: "Programme Manager", ar: "إدارة البرنامج" },
    { id: "reveal" as const, icon: EyeOff, en: "Read & Reveal", ar: "اقرأ وستظهر" },
    { id: "check" as const, icon: FileAudio, en: "Recording Check", ar: "فحص التسجيل" },
  ];
  const labels: Record<View, [string, string]> = {
    home: ["", ""], reading: ["Pre-Ramadan Basic Class", "دورة القراءة قبل رمضان"], journey: ["Ramadan Journey", "رحلة رمضان"],
    content: ["Memorisation Content", "محتوى الحفظ"], manager: ["Programme Manager", "إدارة البرنامج"], reveal: ["Read & Reveal", "اقرأ وستظهر"], check: ["Recording Check", "فحص التسجيل"],
  };
  return (
    <div dir={dir}>
      {view === "home" ? (
        <div className="mx-auto max-w-2xl space-y-3 px-4 pb-24 pt-4">
          <div className="flex justify-end">
            <button type="button" onClick={() => navigate("/musabaqah/general")}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 text-sm font-bold text-emerald-900 shadow-sm">
              <Trophy size={16} /> {t("Competition Manager", "إدارة المسابقات")}
            </button>
          </div>
          {cards.map(({ id, icon: Icon, en, ar, subEn, subAr, bg }) => (
            <button key={id} onClick={() => setView(id)} className="flex w-full items-center gap-4 rounded-3xl p-5 text-start text-white shadow-md active:scale-[0.99]" style={{ background: bg }}>
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl" style={{ background: "rgba(255,255,255,.14)" }}><Icon size={28} color="#fde68a" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-black leading-tight">{t(en, ar)}</span>
                <span className="mt-1 block text-[12.5px] leading-snug" style={{ color: "rgba(255,255,255,.8)" }}>{t(subEn, subAr)}</span>
              </span>
            </button>
          ))}
          <p className="px-1 pt-2 text-[11px] font-extrabold uppercase tracking-wider text-gray-500">{t("Admin tools", "أدوات المشرف")}</p>
          <div className="grid grid-cols-2 gap-2">
            {more.map(({ id, icon: Icon, en, ar }) => (
              <button key={id} onClick={() => setView(id)} className="flex min-h-12 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-bold text-gray-800">
                <Icon size={16} color="#064E3B" /> {t(en, ar)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {view !== "reading" && (
            <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 pt-3">
              <button onClick={() => setView("home")} className="inline-flex h-10 items-center gap-1 rounded-xl bg-gray-100 px-3 text-sm font-bold text-gray-800">
                <ArrowLeft size={16} style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} /> {t("Back", "رجوع")}
              </button>
              <span className="truncate text-sm font-black text-gray-900">{t(labels[view][0], labels[view][1])}</span>
            </div>
          )}
          <Suspense fallback={<Spinner />}>
            {view === "reading" ? <ReadingClassManager /> : view === "journey" ? <RamadanJourney /> : view === "content" ? <RamadanJourneyAdmin />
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
    return JOURNEY_PUBLIC
      ? <Suspense fallback={<Spinner />}><RamadanParticipantExperience /></Suspense>
      : <ComingSoon />;
  }
  return <AdminTools />;
}
