import { useState } from "react";
import {
  BookOpen, BookText, Check, ChevronRight, Flame, Heart, Lock, Moon,
  Sparkles, Star, Trophy, Volume2, Home, ScrollText, Gift,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

type QuestTab = "journey" | "story" | "deeds" | "duas" | "leaderboard";

const tabs: { id: QuestTab; label: string; ar: string; icon: typeof Moon }[] = [
  { id: "journey", label: "Journey Map", ar: "خريطة الرحلة", icon: Home },
  { id: "story", label: "Story Reader", ar: "قارئ القصص", icon: BookOpen },
  { id: "deeds", label: "My Deeds", ar: "أعمالي", icon: Heart },
  { id: "duas", label: "Duas & Dhikr", ar: "الأدعية والأذكار", icon: ScrollText },
  { id: "leaderboard", label: "Leaderboard", ar: "لوحة المتصدرين", icon: Trophy },
];

const dayTitles = [
  "A Beautiful Beginning", "The Gift of Intention", "The First Light", "A Generous Heart", "The Power of Dua",
  "A Moment of Gratitude", "Kindness to Others", "The Night Prayer", "The Qur'an Companion", "A Secret Good Deed",
  "Patience and Hope", "The Art of Giving", "Remembering Allah", "A Clean Heart", "The Blessed Night",
  "A Family of Faith", "The Value of Time", "A Gentle Word", "The Beauty of Charity", "The Mid-Ramadan Promise",
  "A Night of Reflection", "Forgive and Be Forgiven", "The Joy of Sharing", "A Heart at Peace", "The Last Ten Nights",
  "Seeking Laylatul Qadr", "A Du'a from the Heart", "Finishing with Excellence", "A Promise to Continue", "Eid Is Near",
];

const sampleDeeds = [
  "Pray the five daily prayers on time",
  "Read and reflect on a portion of the Qur'an",
  "Make du'a for someone without telling them",
];

export default function AdminRamadanQuestExperience() {
  const { t, dir } = useLanguage();
  const [activeTab, setActiveTab] = useState<QuestTab>("journey");
  const [selectedDay, setSelectedDay] = useState(2);
  const [notice, setNotice] = useState("");
  const completedDays = 1;
  const streak = 1;
  const progress = Math.round((completedDays / 30) * 100);
  const title = dayTitles[selectedDay - 1];

  const openDay = (day: number) => {
    if (day > 2) {
      setNotice(t("This day is locked. Complete the previous day to continue.", "هذا اليوم مغلق. أكمل اليوم السابق للمتابعة."));
      window.setTimeout(() => setNotice(""), 2600);
      return;
    }
    setSelectedDay(day);
    setActiveTab("journey");
  };

  return (
    <main dir={dir} className="min-h-screen bg-[#071827] px-3 pb-28 pt-4 text-white sm:px-6 sm:pt-7">
      <div className="mx-auto max-w-5xl overflow-hidden rounded-[30px] border border-white/10 bg-[#102b3c] shadow-2xl shadow-black/30">
        <header className="relative overflow-hidden bg-[radial-gradient(ellipse_at_top,#31566b_0%,#17394b_48%,#102b3c_100%)] px-5 pb-7 pt-6 sm:px-8 sm:pb-9">
          <div className="pointer-events-none absolute -right-8 -top-10 h-48 w-48 rounded-full border border-amber-200/10" />
          <div className="pointer-events-none absolute -right-1 top-2 h-28 w-28 rounded-full border border-amber-200/10" />
          <div className="relative flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-black tracking-[.28em] text-amber-200/90">{t("TAHLEEM ACADEMY PRESENTS", "أكاديمية تعليم تقدم")}</p>
              <h1 className="mt-2 max-w-xl font-serif text-[28px] font-black leading-tight sm:text-4xl">{t("Ramadan: The 30-Day Quest", "رمضان: رحلة الثلاثين يومًا")}</h1>
              <p className="mt-2 text-sm text-slate-200/80">{t("A month of little steps, beautiful deeds and a heart closer to Allah.", "شهر من الخطوات الصغيرة والأعمال الجميلة والقلب الأقرب إلى الله.")}</p>
            </div>
            <div className="hidden h-20 w-20 shrink-0 items-center justify-center rounded-full border border-amber-200/30 bg-amber-100/10 sm:flex">
              <Moon className="h-10 w-10 fill-amber-200 text-amber-200" />
            </div>
          </div>

          <div className="relative mt-6 grid grid-cols-3 gap-2 sm:gap-3">
            <div className="rounded-2xl border border-white/10 bg-black/15 p-3 sm:p-4">
              <div className="flex items-center gap-2 text-amber-200"><Star size={15} /><span className="text-[10px] font-bold uppercase tracking-wider">{t("Your progress", "تقدمك")}</span></div>
              <p className="mt-2 text-2xl font-black tabular-nums sm:text-3xl">{completedDays}<span className="text-sm font-semibold text-slate-300"> / 30</span></p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-amber-300" style={{ width: progress + "%" }} /></div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/15 p-3 sm:p-4">
              <div className="flex items-center gap-2 text-orange-200"><Flame size={15} /><span className="text-[10px] font-bold uppercase tracking-wider">{t("Day streak", "سلسلة الأيام")}</span></div>
              <p className="mt-2 text-2xl font-black tabular-nums sm:text-3xl">{streak}<span className="ml-1 text-sm font-semibold text-slate-300">{t("day", "يوم")}</span></p>
              <p className="mt-2 text-[10px] text-slate-300">{t("Keep your good habits glowing", "حافظ على نور عاداتك الحسنة")}</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/15 p-3 sm:p-4">
              <div className="flex items-center gap-2 text-emerald-200"><Trophy size={15} /><span className="text-[10px] font-bold uppercase tracking-wider">{t("Your rank", "رتبتك")}</span></div>
              <p className="mt-2 text-lg font-black sm:text-2xl">{t("New Moon", "الهلال الجديد")}</p>
              <p className="mt-2 text-[10px] text-slate-300">{t("Every deed counts", "كل عمل له أجر")}</p>
            </div>
          </div>
        </header>

        <section className="border-b border-white/10 bg-[#173849] px-4 py-3 sm:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-amber-200/70 bg-[#c28a43] text-sm font-black text-[#38230f]">PS</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold">{t("Preview Student", "طالب تجريبي")}</p>
              <p className="text-[11px] text-slate-300">{t("Your Ramadan adventure starts here", "تبدأ مغامرتك الرمضانية من هنا")}</p>
            </div>
            <span className="rounded-full border border-amber-200/20 bg-amber-200/10 px-3 py-1 text-[10px] font-bold text-amber-100">{t("30-Day Challenge", "تحدي ٣٠ يومًا")}</span>
          </div>
        </section>

        <div className="min-h-[520px] bg-[radial-gradient(ellipse_at_50%_0%,#24475a_0%,#142f40_58%,#102b3c_100%)] px-4 py-5 sm:px-8 sm:py-7">
          {activeTab === "journey" && (
            <>
              <div className="mb-5 flex items-end justify-between gap-3">
                <div><p className="text-[10px] font-black tracking-[.22em] text-amber-200">{t("YOUR ADVENTURE", "مغامرتك")}</p><h2 className="mt-1 text-xl font-black sm:text-2xl">{t("The Ramadan Journey", "رحلة رمضان")}</h2><p className="mt-1 text-xs text-slate-300">{t("Unlock each lantern as you grow through the month.", "افتح كل فانوس مع تقدمك خلال الشهر.")}</p></div>
                <span className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-amber-100">{t("Day 2 of 30", "اليوم ٢ من ٣٠")}</span>
              </div>

              <div className="relative overflow-hidden rounded-[26px] border border-white/10 bg-[linear-gradient(180deg,#193d50_0%,#1b3544_55%,#332e35_100%)] px-3 py-6 sm:px-6">
                <div className="pointer-events-none absolute inset-0 opacity-50" style={{ backgroundImage: "radial-gradient(#f5d99a 0.7px,transparent 0.7px)", backgroundSize: "27px 27px" }} />
                <div className="relative mb-5 flex items-center justify-center gap-3">
                  <span className="h-px w-10 bg-amber-200/50" /><span className="text-[10px] font-black tracking-[.25em] text-amber-100">{t("THE 30 LANTERNS", "الفوانيس الثلاثون")}</span><span className="h-px w-10 bg-amber-200/50" />
                </div>
                <div className="relative grid grid-cols-5 gap-x-2 gap-y-5 sm:grid-cols-6 sm:gap-x-5 sm:gap-y-7">
                  {Array.from({ length: 30 }, (_, index) => {
                    const day = index + 1;
                    const done = day === 1;
                    const active = day === 2;
                    const locked = day > 2;
                    return (
                      <button key={day} type="button" onClick={() => openDay(day)} aria-label={t("Day " + day, "اليوم " + day)}
                        className="group flex min-w-0 flex-col items-center gap-1.5 rounded-xl py-1 transition hover:-translate-y-1 focus:outline-none focus:ring-2 focus:ring-amber-200">
                        <span className={`relative flex h-12 w-10 items-center justify-center rounded-[13px] border shadow-lg transition sm:h-14 sm:w-12 ${done ? "border-emerald-200 bg-gradient-to-b from-emerald-300 to-emerald-700 text-emerald-950 shadow-emerald-950/30" : active ? "border-amber-100 bg-gradient-to-b from-amber-100 to-amber-500 text-amber-950 shadow-amber-300/30 ring-2 ring-amber-200/30" : "border-slate-400/40 bg-gradient-to-b from-slate-500 to-slate-700 text-slate-200 shadow-black/20 opacity-75"}`}>
                          <span className="absolute -top-2 h-2 w-3 rounded-t-full border border-current/50" />
                          {done ? <Check size={18} strokeWidth={3} /> : locked ? <Lock size={14} /> : <span className="font-serif text-base font-black">{day}</span>}
                          {active && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 animate-pulse rounded-full bg-amber-200 ring-2 ring-[#1b3544]" />}
                        </span>
                        <span className={`text-[9px] font-bold sm:text-[10px] ${active ? "text-amber-100" : done ? "text-emerald-200" : "text-slate-400"}`}>{t("Day " + day, "اليوم " + day)}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="pointer-events-none relative mt-6 flex items-end justify-between border-t border-white/10 pt-4">
                  <div className="flex items-center gap-2 text-[10px] text-slate-300"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" />{t("Completed", "مكتمل")}<span className="ml-2 h-2.5 w-2.5 rounded-sm bg-amber-300" />{t("Active", "نشط")}<span className="ml-2 h-2.5 w-2.5 rounded-sm bg-slate-500" />{t("Locked", "مغلق")}</div>
                  <Moon className="h-7 w-7 fill-amber-200/80 text-amber-100/80" />
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-[1.1fr_.9fr]">
                <article className="rounded-2xl border border-white/10 bg-white/[.06] p-4">
                  <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-black tracking-[.18em] text-amber-200">{t("TODAY'S STORY", "قصة اليوم")}</span><span className="rounded-full bg-amber-200/10 px-2.5 py-1 text-[10px] font-bold text-amber-100">{t("Day " + selectedDay, "اليوم " + selectedDay)}</span></div>
                  <h3 className="mt-2 text-lg font-black">{dayTitles[selectedDay - 1]}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{t("A short story and reflection to help you discover one beautiful lesson from Ramadan.", "قصة قصيرة وتأمل يساعدانك على اكتشاف درس جميل من رمضان.")}</p>
                  <button type="button" onClick={() => setActiveTab("story")} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-xs font-black text-[#38250e] shadow-lg shadow-amber-950/20">{t("Continue Story & Deeds", "تابع القصة والأعمال")}<ChevronRight size={15} /></button>
                </article>
                <article className="rounded-2xl border border-emerald-200/15 bg-emerald-950/20 p-4">
                  <div className="flex items-center gap-2 text-emerald-200"><Heart size={15} /><span className="text-[10px] font-black tracking-[.18em]">{t("TODAY'S DEEDS", "أعمال اليوم")}</span></div>
                  <p className="mt-2 text-sm font-bold">{t("Small deeds, great rewards.", "أعمال صغيرة وأجور عظيمة.")}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{t("Your daily deed list is ready for this stage of the journey.", "قائمة أعمالك اليومية جاهزة لهذه المرحلة من الرحلة.")}</p>
                  <button type="button" onClick={() => setActiveTab("deeds")} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-emerald-200/20 bg-emerald-200/10 px-4 py-2.5 text-xs font-bold text-emerald-100">{t("View My Deeds", "عرض أعمالي")}<ChevronRight size={15} /></button>
                </article>
              </div>
              <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-white/10 bg-black/10 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 text-xs text-slate-300"><Sparkles size={15} className="text-amber-200" />{t("A new lantern opens as you complete each day's journey.", "يفتح فانوس جديد عند إكمال رحلة كل يوم.")}</div>
                <button type="button" onClick={() => { setActiveTab("story"); setSelectedDay(2); }} className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200/20 bg-amber-200/10 px-3 py-2 text-xs font-bold text-amber-100"><Volume2 size={15} />{t("Start Audio Story", "ابدأ القصة الصوتية")}</button>
              </div>
            </>
          )}

          {activeTab === "story" && <section className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-white/[.06] p-5 sm:p-8"><p className="text-[10px] font-black tracking-[.2em] text-amber-200">{t("STORY READER · DAY " + selectedDay, "قارئ القصص · اليوم " + selectedDay)}</p><h2 className="mt-3 font-serif text-3xl font-black">{dayTitles[selectedDay - 1]}</h2><p className="mt-4 text-sm leading-7 text-slate-200">{t("Every Ramadan journey begins with an intention. Take a quiet moment to renew your intention, seek Allah's pleasure, and make this day a step towards a better heart.", "تبدأ كل رحلة رمضانية بالنية. خذ لحظة هادئة لتجديد نيتك وابتغاء مرضاة الله واجعل هذا اليوم خطوة نحو قلب أفضل.")}</p><div className="mt-6 rounded-2xl border border-amber-200/15 bg-amber-200/[.07] p-4"><p className="text-xs font-bold text-amber-100">{t("A moment to reflect", "لحظة للتأمل")}</p><p className="mt-2 text-sm text-slate-200">{t("What is one sincere deed you can do today, even if nobody sees it?", "ما العمل الصادق الذي يمكنك فعله اليوم ولو لم يرك أحد؟")}</p></div><button type="button" onClick={() => setActiveTab("deeds")} className="mt-5 rounded-xl bg-amber-300 px-5 py-3 text-sm font-black text-[#38250e]">{t("Continue to My Deeds", "تابع إلى أعمالي")}</button></section>}

          {activeTab === "deeds" && <section className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-white/[.06] p-5 sm:p-8"><p className="text-[10px] font-black tracking-[.2em] text-emerald-200">{t("MY DEEDS · DAY " + selectedDay, "أعمالي · اليوم " + selectedDay)}</p><h2 className="mt-3 text-2xl font-black">{t("Today's good deeds", "أعمال الخير اليوم")}</h2><p className="mt-2 text-sm text-slate-300">{t("A simple checklist for your daily Ramadan goals.", "قائمة بسيطة لأهدافك الرمضانية اليومية.")}</p><div className="mt-5 space-y-3">{sampleDeeds.map((deed, i) => <div key={deed} className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/10 p-3"><span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-200/10 text-xs font-black text-emerald-100">{i + 1}</span><p className="text-sm text-slate-100">{t(deed, ["حافظ على الصلوات الخمس في أوقاتها","اقرأ وتدبر جزءًا من القرآن","ادعُ لشخص بظهر الغيب"][i])}</p></div>)}</div></section>}

          {activeTab === "duas" && <section className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-white/[.06] p-5 sm:p-8"><p className="text-[10px] font-black tracking-[.2em] text-amber-200">{t("DUAS & DHIKR", "الأدعية والأذكار")}</p><h2 className="mt-3 text-2xl font-black">{t("Words to keep close", "كلمات لا تفارق قلبك")}</h2><div className="mt-5 rounded-2xl border border-amber-200/15 bg-amber-200/[.07] p-5 text-center"><p dir="rtl" className="font-serif text-2xl leading-loose text-amber-100">رَبَّنَا تَقَبَّلْ مِنَّا إِنَّكَ أَنْتَ السَّمِيعُ الْعَلِيمُ</p><p className="mt-3 text-xs text-slate-300">{t("Our Lord, accept from us. Indeed, You are the All-Hearing, All-Knowing.", "ربنا تقبل منا إنك أنت السميع العليم.")}</p></div></section>}

          {activeTab === "leaderboard" && <section className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-white/[.06] p-5 sm:p-8"><p className="text-[10px] font-black tracking-[.2em] text-amber-200">{t("LEADERBOARD", "لوحة المتصدرين")}</p><h2 className="mt-3 text-2xl font-black">{t("Good deeds shine together", "تتألق الأعمال الصالحة معًا")}</h2><div className="mt-5 flex items-center gap-3 rounded-xl border border-amber-200/20 bg-amber-200/[.08] p-4"><Trophy className="text-amber-200" /><div><p className="text-sm font-bold">{t("Leaderboard preview", "معاينة لوحة المتصدرين")}</p><p className="text-xs text-slate-300">{t("Student rankings will appear here when the programme is connected.", "ستظهر مراتب الطلاب هنا عند ربط البرنامج.")}</p></div></div></section>}
        </div>

        {notice && <div role="status" className="mx-4 mb-3 rounded-xl border border-amber-200/20 bg-amber-200/10 px-4 py-3 text-xs font-semibold text-amber-100">{notice}</div>}
        <nav aria-label={t("Ramadan navigation", "التنقل في رمضان")} className="sticky bottom-0 z-10 grid grid-cols-5 border-t border-white/10 bg-[#0c2433]/95 px-1 py-2 backdrop-blur sm:px-4">
          {tabs.map(({ id, label, ar, icon: Icon }) => (
            <button key={id} type="button" onClick={() => setActiveTab(id)} aria-current={activeTab === id ? "page" : undefined}
              className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-center transition ${activeTab === id ? "bg-amber-200/10 text-amber-100" : "text-slate-400 hover:text-white"}`}>
              <Icon size={18} />
              <span className="truncate text-[9px] font-bold sm:text-[11px]">{t(label, ar)}</span>
            </button>
          ))}
        </nav>
      </div>
      <p className="mx-auto mt-3 max-w-5xl text-center text-[10px] text-slate-500">{t("Admin preview · Student access is not enabled yet", "معاينة الإدارة · لم يتم تفعيل وصول الطلاب بعد")}</p>
    </main>
  );
}
