import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BookOpen, Flame, Clock, BarChart3, CalendarDays, Layers, FileText,
  StickyNote, Trophy, ArrowUpRight, Search, Target, Play,
  ClipboardCheck, RotateCcw, GraduationCap, Library, Brain, NotebookPen
} from "lucide-react";
import { format, isToday, differenceInCalendarDays, startOfDay } from "date-fns";

const G = "#064E3B";
const GOLD = "#C9973A";

const RevisionHub = () => {
  const { t, language } = useLanguage();
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("all");
  const isArabic = language === "ar";
  const studentLevel = (profile?.level || "").toLowerCase();

  const { data: subjects = [], isLoading: subjectsLoading, isError: subjectsError, refetch } = useQuery({
    queryKey: ["revision-subjects", studentLevel],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("subjects").select("*").eq("is_active", true).order("title");
      if (error) throw error;
      return ((data || []) as any[]).filter((s) => {
        if (Array.isArray(s.levels) && s.levels.length) return s.levels.some((lv: string) => lv.toLowerCase() === studentLevel);
        if (s.level && s.level !== "all") return s.level.split(",").map((x: string) => x.trim().toLowerCase()).includes(studentLevel);
        return true;
      });
    },
  });

  const { data: flashcards = [] } = useQuery({
    queryKey: ["revision-hub-flashcards", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("revision_flashcards" as any).select("id,subject_id");
      if (error) throw error;
      return (data || []) as any[];
    },
  });
  const { data: progress = [] } = useQuery({
    queryKey: ["revision-hub-progress", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("revision_flashcard_progress" as any).select("flashcard_id,status,last_reviewed_at").eq("student_id", user!.id);
      if (error) throw error;
      return (data || []) as any[];
    },
  });
  const { data: quizzes = [] } = useQuery({
    queryKey: ["revision-hub-quizzes", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("revision_quiz_sessions" as any).select("*").eq("student_id", user!.id).order("completed_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data || []) as any[];
    },
  });
  const { data: summaries = [] } = useQuery({
    queryKey: ["revision-hub-summaries"],
    queryFn: async () => {
      const { data, error } = await supabase.from("revision_summaries" as any).select("id,subject_id");
      if (error) throw error;
      return (data || []) as any[];
    },
  });
  const { data: notes = [] } = useQuery({
    queryKey: ["revision-hub-notes", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("revision_notes" as any).select("id").eq("student_id", user!.id);
      if (error) throw error;
      return (data || []) as any[];
    },
  });
  const { data: schedule = [] } = useQuery({
    queryKey: ["revision-hub-schedule", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("revision_schedule" as any).select("*").eq("student_id", user!.id).eq("scheduled_date", format(new Date(), "yyyy-MM-dd")).eq("is_completed", false);
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  const subjectStats = useMemo(() => subjects.map((subject: any) => {
    const cards = flashcards.filter((c: any) => c.subject_id === subject.id);
    const cardIds = new Set(cards.map((c: any) => c.id));
    const subjectProgress = progress.filter((p: any) => cardIds.has(p.flashcard_id));
    const mastered = subjectProgress.filter((p: any) => p.status === "known").length;
    const learning = subjectProgress.filter((p: any) => p.status === "learning").length;
    const subjectQuizzes = quizzes.filter((q: any) => q.subject_id === subject.id);
    const avg = subjectQuizzes.length ? Math.round(subjectQuizzes.reduce((sum: number, q: any) => sum + Number(q.percentage || 0), 0) / subjectQuizzes.length) : null;
    return { ...subject, cardCount: cards.length, mastered, learning, mastery: cards.length ? Math.round(mastered / cards.length * 100) : 0, quizCount: subjectQuizzes.length, quizAvg: avg, summaryCount: summaries.filter((s: any) => s.subject_id === subject.id).length };
  }), [subjects, flashcards, progress, quizzes, summaries]);

  const filteredSubjects = subjectStats.filter((s: any) => {
    const name = `${s.title || ""} ${s.title_ar || ""}`.toLowerCase();
    const matchesSearch = name.includes(search.toLowerCase());
    const levels = Array.isArray(s.levels) && s.levels.length ? s.levels : (s.level && s.level !== "all" ? s.level.split(",").map((x: string) => x.trim()) : []);
    const matchesLevel = levelFilter === "all" || levels.some((lv: string) => lv.toLowerCase() === levelFilter);
    return matchesSearch && matchesLevel;
  });

  const todayMastered = progress.filter((p: any) => p.status === "known" && p.last_reviewed_at && isToday(new Date(p.last_reviewed_at))).length;
  const recentQuizzes = quizzes.filter((q: any) => q.completed_at && differenceInCalendarDays(new Date(), new Date(q.completed_at)) <= 6);
  const weekAverage = recentQuizzes.length ? Math.round(recentQuizzes.reduce((sum: number, q: any) => sum + Number(q.percentage || 0), 0) / recentQuizzes.length) : 0;
  const activeDays = [...new Set([
    ...progress.filter((p: any) => p.last_reviewed_at).map((p: any) => startOfDay(new Date(p.last_reviewed_at)).getTime()),
    ...quizzes.filter((q: any) => q.completed_at).map((q: any) => startOfDay(new Date(q.completed_at)).getTime()),
  ])].sort((a, b) => b - a);
  let streak = 0;
  const today = startOfDay(new Date()).getTime();
  const firstDay = activeDays[0] === today ? 0 : activeDays[0] === today - 86400000 ? 1 : -1;
  if (firstDay >= 0) {
    for (let i = firstDay; i < activeDays.length && activeDays[i] === today - (i - firstDay) * 86400000; i++) streak++;
  }
  const visibleSubjectIds = new Set(subjects.map((s: any) => s.id));
  const visibleCardIds = new Set(flashcards.filter((c: any) => visibleSubjectIds.has(c.subject_id)).map((c: any) => c.id));
  const overallCards = visibleCardIds.size;
  const overallMastered = progress.filter((p: any) => p.status === "known" && visibleCardIds.has(p.flashcard_id)).length;
  const overallMastery = overallCards ? Math.round(overallMastered / overallCards * 100) : 0;
  const levels = [...new Set(subjects.flatMap((s: any) => Array.isArray(s.levels) && s.levels.length ? s.levels : (s.level && s.level !== "all" ? s.level.split(",").map((x: string) => x.trim()) : [])))].filter(Boolean) as string[];

  if (!user) return <div className="container mx-auto px-4 py-8"><Skeleton className="h-64 rounded-2xl" /></div>;
  if (subjectsLoading) return <div className="container mx-auto max-w-5xl px-4 py-8 space-y-4"><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-24 rounded-2xl" /><div className="grid grid-cols-2 gap-4"><Skeleton className="h-40" /><Skeleton className="h-40" /></div></div>;

  const openTab = (id: string, tab: string) => navigate(`/student/revision/${id}?tab=${tab}`);
  const title = (s: any) => isArabic ? s.title_ar || s.title : s.title;

  return (
    <div className="min-h-screen" style={{ background: "#F7F5EF", fontFamily: "'Cairo', sans-serif" }}>
      <div className="relative overflow-hidden" style={{ background: "linear-gradient(125deg,#063D30 0%,#08705B 100%)" }}>
        <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full opacity-10" style={{ background: "radial-gradient(circle,#F4D58D,transparent 70%)" }} />
        <div className="relative mx-auto max-w-6xl px-4 pb-8 pt-8 md:px-6 md:pb-10">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.18em]" style={{ color: "#D9C38D" }}><BookOpen size={15} /> TA HLEEM ACADEMY · STUDENT LEARNING</div>
          <div className="mt-4 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-xl">
              <h1 className="text-3xl font-bold text-white md:text-4xl" style={{ fontFamily: isArabic ? "'Amiri',serif" : "'Playfair Display',serif" }}>{t("Revision Centre", "مركز المراجعة")}</h1>
              <p className="mt-2 text-sm md:text-base" style={{ color: "#D9EAE3" }}>{t("A single place to practise, test yourself and track progress across every subject.", "مكان واحد للممارسة والاختبار ومتابعة تقدمك في جميع المواد.")}</p>
              <p className="mt-2 text-sm" dir="rtl" style={{ color: "#E8C070" }}>المراجعة تثبّت العلم — Review strengthens knowledge</p>
            </div>
            <div className="rounded-2xl border p-4 md:min-w-64" style={{ background: "rgba(255,255,255,.10)", borderColor: "rgba(255,255,255,.18)" }}>
              <div className="flex items-center justify-between text-xs text-white/80"><span>{t("Overall flashcard mastery", "إتقان البطاقات")}</span><Target size={16} /></div>
              <div className="mt-2 flex items-end justify-between"><span className="text-3xl font-bold text-white">{overallMastery}%</span><span className="text-xs text-white/70">{overallMastered}/{overallCards} {t("cards", "بطاقة")}</span></div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full" style={{ width: `${overallMastery}%`, background: "#E8C070" }} /></div>
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-6xl space-y-7 px-4 py-6 md:px-6 md:py-8">
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { icon: Layers, value: todayMastered, label: t("Mastered today", "أُتقنت اليوم"), note: t("Flashcards", "بطاقات"), color: G, bg: "#EAF5EF" },
            { icon: BarChart3, value: `${weekAverage}%`, label: t("Quiz average", "متوسط الاختبارات"), note: t("Last 7 days", "آخر ٧ أيام"), color: "#A16207", bg: "#FFF7E5" },
            { icon: Flame, value: streak, label: t("Study streak", "أيام المداومة"), note: t("Consecutive days", "أيام متتالية"), color: "#C2410C", bg: "#FFF0E8" },
            { icon: ClipboardCheck, value: quizzes.length, label: t("Quizzes completed", "اختبارات مكتملة"), note: t("Recent history", "السجل الأخير"), color: "#285B8F", bg: "#EDF4FC" },
          ].map((item, i) => <Card key={i} className="border-0 shadow-sm" style={{ borderRadius: 18, background: item.bg }}><CardContent className="flex items-center gap-3 p-4 md:p-5"><div className="rounded-xl p-2.5" style={{ background: "#FFFFFFB8", color: item.color }}><item.icon size={21} /></div><div className="min-w-0"><div className="text-2xl font-bold leading-tight" style={{ color: item.color }}>{item.value}</div><div className="mt-1 text-xs font-semibold text-slate-700">{item.label}</div><div className="text-[11px] text-slate-500">{item.note}</div></div></CardContent></Card>)}
        </section>

        {schedule.length > 0 && <Card className="overflow-hidden border-0 shadow-sm" style={{ borderRadius: 18 }}>
          <CardContent className="p-0">
            <div className="flex items-center justify-between px-5 py-4" style={{ background: "#FFF8E8" }}><div className="flex items-center gap-2 font-bold" style={{ color: G }}><CalendarDays size={19} /> {t("Your revision plan for today", "خطة مراجعتك لليوم")}</div><Badge className="border-0" style={{ background: "#F4E2B9", color: "#805B16" }}>{schedule.length} {t("tasks", "مهام")}</Badge></div>
            <div className="divide-y">{schedule.map((item: any) => { const subj = subjects.find((s: any) => s.id === item.subject_id); return <div key={item.id} className="flex items-center justify-between gap-3 px-5 py-3"><div className="min-w-0"><div className="truncate text-sm font-semibold text-slate-800">{subj ? title(subj) : t("Subject revision", "مراجعة المادة")}</div><div className="text-xs text-slate-500">{item.revision_type} · {item.duration_minutes || 0} {t("min", "دقيقة")}</div></div><Button size="sm" onClick={() => subj && openTab(subj.id, "flashcards")} style={{ background: G }}><Play size={13} className="mr-1" />{t("Start", "ابدأ")}</Button></div>; })}</div>
          </CardContent>
        </Card>}

        <section>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div><div className="flex items-center gap-2"><Library size={20} style={{ color: GOLD }} /><h2 className="text-xl font-bold" style={{ color: G }}>{t("All your subjects", "جميع موادك")}</h2></div><p className="mt-1 text-sm text-slate-500">{t("Choose a subject, then pick the revision activity you need.", "اختر المادة ثم حدد نشاط المراجعة الذي تحتاجه.")}</p></div>
            <Badge variant="outline" className="w-fit border-emerald-200 bg-white px-3 py-1 text-emerald-800">{filteredSubjects.length} {t("subjects", "مواد")}</Badge>
          </div>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t("Search your subjects…", "ابحث في موادك…")} className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100" /></div>
            <select value={levelFilter} onChange={e => setLevelFilter(e.target.value)} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-emerald-700"><option value="all">{t("All levels", "جميع المستويات")}</option>{levels.map((lv: string) => <option key={lv} value={lv.toLowerCase()}>{lv}</option>)}</select>
          </div>

          {subjectsError ? <Card className="border-red-100 bg-white"><CardContent className="p-8 text-center"><p className="font-semibold text-slate-800">{t("We couldn't load your subjects.", "تعذر تحميل المواد.")}</p><p className="mt-1 text-sm text-slate-500">{t("Please check your connection and try again.", "تحقق من الاتصال وحاول مرة أخرى.")}</p><Button className="mt-4" onClick={() => refetch()} style={{ background: G }}><RotateCcw size={14} className="mr-2" />{t("Try again", "أعد المحاولة")}</Button></CardContent></Card>
          : filteredSubjects.length === 0 ? <Card className="border-0 bg-white shadow-sm" style={{ borderRadius: 18 }}><CardContent className="px-6 py-12 text-center"><GraduationCap className="mx-auto mb-3 text-slate-300" size={42} /><h3 className="font-bold text-slate-700">{search ? t("No matching subjects", "لا توجد مواد مطابقة") : t("No subjects available yet", "لا توجد مواد متاحة حالياً")}</h3><p className="mx-auto mt-2 max-w-md text-sm text-slate-500">{profile?.level ? t("There are no active subjects assigned to your level. Please contact your teacher or administrator.", "لا توجد مواد نشطة مرتبطة بمستواك. يرجى التواصل مع المعلم أو المشرف.") : t("Your academic level has not been assigned yet. Please contact your administrator.", "لم يتم تعيين مستواك الدراسي بعد. يرجى التواصل مع المشرف.")}</p></CardContent></Card>
          : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{filteredSubjects.map((s: any) => <Card key={s.id} className="group overflow-hidden border border-slate-100 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg" style={{ borderRadius: 18 }}>
            <CardContent className="p-0">
              <button onClick={() => openTab(s.id, "flashcards")} className="block w-full p-5 text-left">
                <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-base font-bold leading-snug text-slate-900 group-hover:text-emerald-800">{title(s)}</h3>{s.title_ar && !isArabic && <p dir="rtl" className="mt-1 text-sm text-slate-500">{s.title_ar}</p>}</div><div className="rounded-xl p-2.5" style={{ background: "#EAF5EF", color: G }}><BookOpen size={20} /></div></div>
                <div className="mt-4 flex items-center justify-between text-xs text-slate-500"><span>{s.cardCount} {t("flashcards", "بطاقات")}</span><span>{s.quizCount} {t("quizzes", "اختبارات")}</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${s.mastery}%`, background: "#15966B" }} /></div>
                <div className="mt-2 flex items-center justify-between text-xs"><span className="font-semibold text-emerald-800">{s.mastery}% {t("mastered", "متقن")}</span><span className="text-slate-500">{s.mastered}/{s.cardCount}</span></div>
              </button>
              <div className="grid grid-cols-2 gap-2 px-4 pb-4">
                <Button variant="outline" size="sm" className="justify-start border-emerald-100 text-emerald-900 hover:bg-emerald-50" onClick={() => openTab(s.id, "flashcards")}><Layers size={14} className="mr-2" />{t("Flashcards", "بطاقات")}</Button>
                <Button variant="outline" size="sm" className="justify-start border-amber-100 text-amber-900 hover:bg-amber-50" onClick={() => openTab(s.id, "quiz")}><Brain size={14} className="mr-2" />{t("Take a quiz", "اختبر نفسك")}</Button>
                <Button variant="outline" size="sm" className="justify-start" onClick={() => openTab(s.id, "summaries")}><FileText size={14} className="mr-2" />{t("Summaries", "ملخصات")} <span className="ml-auto text-[10px] text-slate-400">{s.summaryCount}</span></Button>
                <Button variant="outline" size="sm" className="justify-start" onClick={() => openTab(s.id, "notes")}><NotebookPen size={14} className="mr-2" />{t("My notes", "ملاحظاتي")}</Button>
                <Button variant="outline" size="sm" className="col-span-2 justify-center" onClick={() => openTab(s.id, "progress")}><BarChart3 size={14} className="mr-2" />{t("View learning progress", "عرض تقدم التعلم")}<ArrowUpRight size={13} className="ml-1" /></Button>
              </div>
            </CardContent>
          </Card>)}</div>}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <Card className="border-0 shadow-sm" style={{ borderRadius: 18 }}><CardContent className="flex gap-4 p-5"><div className="rounded-xl p-3" style={{ background: "#FFF6E5", color: "#A16207" }}><StickyNote size={22} /></div><div className="min-w-0 flex-1"><h3 className="font-bold text-slate-800">{t("Your personal notes", "ملاحظاتك الشخصية")}</h3><p className="mt-1 text-sm text-slate-500">{t("Notes are saved inside each subject so you can return to them while revising.", "تُحفظ الملاحظات داخل كل مادة لتعود إليها أثناء المراجعة.")}</p><p className="mt-2 text-xs font-semibold text-slate-600">{notes.length} {t("saved notes", "ملاحظات محفوظة")}</p></div></CardContent></Card>
          <Card className="border-0 shadow-sm" style={{ borderRadius: 18 }}><CardContent className="flex gap-4 p-5"><div className="rounded-xl p-3" style={{ background: "#EAF2FC", color: "#285B8F" }}><Trophy size={22} /></div><div className="min-w-0 flex-1"><h3 className="font-bold text-slate-800">{t("Keep your progress going", "واصل تقدمك")}</h3><p className="mt-1 text-sm text-slate-500">{t("Review a few cards every day, complete quizzes and revisit topics you find difficult.", "راجع بعض البطاقات يومياً، وأكمل الاختبارات، وعد إلى الموضوعات الصعبة.")}</p><p className="mt-2 text-xs font-semibold text-slate-600">{streak} {t("day study streak", "أيام من المداومة")}</p></div></CardContent></Card>
        </section>

        {quizzes.length > 0 && <section><div className="mb-3 flex items-center gap-2"><Trophy size={19} style={{ color: GOLD }} /><h2 className="text-lg font-bold" style={{ color: G }}>{t("Recent quiz results", "نتائج الاختبارات الأخيرة")}</h2></div><div className="space-y-2">{quizzes.slice(0, 5).map((q: any) => { const subj = subjects.find((s: any) => s.id === q.subject_id); const pct = Math.round(Number(q.percentage || 0)); return <Card key={q.id} className="border-0 shadow-sm" style={{ borderRadius: 14 }}><CardContent className="flex items-center justify-between gap-3 p-4"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{subj ? title(subj) : t("Quiz", "اختبار")}</p><p className="mt-1 text-xs text-slate-500">{q.completed_at ? format(new Date(q.completed_at), "MMM d, yyyy · h:mm a") : ""}</p></div><div className="shrink-0 text-right"><p className="font-bold" style={{ color: pct >= 70 ? "#15803D" : "#B45309" }}>{pct}%</p><p className="text-xs text-slate-500">{q.score}/{q.total}</p></div></CardContent></Card>; })}</div></section>}
        <div className="pb-4 text-center text-xs text-slate-400">{t("Small, consistent revision builds lasting knowledge.", "المراجعة المستمرة تبني علماً راسخاً.")}</div>
      </main>
    </div>
  );
};

export default RevisionHub;
