import { lazy, Suspense, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Moon, Sparkles, BookOpen, Users, Mic, Loader2, EyeOff, FileAudio, Map as MapIcon, CalendarDays, Trophy, GraduationCap } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";

// Loaded only for admins, so other roles never download the tools.
const RecitationReveal = lazy(() => import("@/components/ramadan/RecitationReveal"));
const RecitationChecker = lazy(() => import("@/components/ramadan/RecitationChecker"));
const RamadanJourney = lazy(() => import("@/components/ramadan/RamadanJourney"));
const RamadanProgrammeManager = lazy(() => import("@/components/ramadan/RamadanProgrammeManager"));
const RamadanParticipantExperience = lazy(() => import("@/components/ramadan/RamadanParticipantExperience"));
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

type Tab = "manager" | "reading" | "journey" | "reveal" | "check";

/** Admin tools: live Read & Reveal + recording-based word check. */
function AdminTools() {
  const { t, dir } = useLanguage();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("reading");
  const tabs = [
    { id: "reading" as const, icon: GraduationCap, en: "Reading Class", ar: "دورة القراءة" },
    { id: "manager" as const, icon: CalendarDays, en: "Programme Manager", ar: "إدارة البرنامج" },
    { id: "journey" as const, icon: MapIcon, en: "Journey",         ar: "الرحلة" },
    { id: "reveal" as const, icon: EyeOff,    en: "Read & Reveal",   ar: "اقرأ وستظهر" },
    { id: "check" as const,  icon: FileAudio, en: "Recording Check", ar: "فحص التسجيل" },
  ];
  return (
    <div dir={dir}>
      <div className="mx-auto flex max-w-2xl justify-end px-4 pt-4">
        <button type="button" onClick={() => navigate("/musabaqah/general")}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 text-sm font-bold text-emerald-900 shadow-sm">
          <Trophy size={16} /> {t("Competition Manager", "إدارة المسابقات")}
        </button>
      </div>
      <div className="mx-auto max-w-2xl px-4 pt-2">
        <div className="grid grid-cols-2 gap-1 rounded-2xl sm:grid-cols-5 bg-gray-100 p-1" role="tablist">
          {tabs.map(({ id, icon: Icon, en, ar }) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold transition"
              style={tab === id ? { background: "#064E3B", color: "#fff" } : { color: "#374151" }}>
              <Icon size={16} /> {t(en, ar)}
            </button>
          ))}
        </div>
      </div>
      <Suspense fallback={<Spinner />}>
        {tab === "reading" ? <ReadingClassManager /> : tab === "manager" ? <RamadanProgrammeManager /> : tab === "journey" ? <RamadanJourney /> : tab === "reveal" ? <RecitationReveal /> : <RecitationChecker />}
      </Suspense>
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
