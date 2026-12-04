import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { readOfflineData, writeOfflineData } from "@/lib/offlineDataCache";
import {
  Users, ClipboardList, BookOpen, TrendingUp, Plus, CheckSquare,
  Activity, ArrowUpRight, UserPlus, Video, CreditCard, Mic,
  AlertCircle, GraduationCap,
} from "lucide-react";

const GREEN = "#0f2d1f";
const GREEN_LIGHT = "#1a4731";
const GOLD = "#c9a84c";

type DashboardStats = {
  students: number;
  courses: number;
  exams: number;
  attempts: number;
  pendingGrading: number;
  activeExams: number;
  violations: number;
  pendingRegistrations: number;
  pendingPayments: number;
};

const initialStats: DashboardStats = {
  students: 0, courses: 0, exams: 0, attempts: 0,
  pendingGrading: 0, activeExams: 0, violations: 0,
  pendingRegistrations: 0, pendingPayments: 0,
};

const formatActivityTime = (iso: string): string => {
  const date = new Date(iso);
  if (isNaN(date.getTime())) return "";
  const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return date.toLocaleDateString("en", { month: "short", day: "numeric" });
};

function MetricCard({ icon: Icon, label, value, to, tone }: {
  icon: any; label: string; value: number; to: string; tone: string;
}) {
  return (
    <Link to={to} className="block min-w-0">
      <Card className="h-full border-gray-200/80 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
        <CardContent className="flex items-center gap-3 p-4 sm:p-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: tone + "16", color: tone }}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-gray-500">{label}</p>
            <p className="mt-1 text-2xl font-bold leading-none tracking-tight text-gray-900 tabular-nums">{value.toLocaleString()}</p>
          </div>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-gray-300" />
        </CardContent>
      </Card>
    </Link>
  );
}

function ActionRow({ to, icon: Icon, title, detail, count, tone }: {
  to: string; icon: any; title: string; detail: string; count: number; tone: string;
}) {
  if (count <= 0) return null;
  return (
    <Link to={to} className="flex items-center gap-3 rounded-xl border border-gray-100 bg-white p-3 transition-colors hover:bg-gray-50">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: tone + "14", color: tone }}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-800">{title}</p>
        <p className="mt-0.5 text-xs text-gray-500">{detail}</p>
      </div>
      <span className="rounded-full px-2.5 py-1 text-xs font-bold tabular-nums" style={{ background: tone + "14", color: tone }}>{count.toLocaleString()}</span>
    </Link>
  );
}

export default function AdminDashboard() {
  const { t, language } = useLanguage();
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>(initialStats);
  const [recentSubs, setRecentSubs] = useState<any[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let alive = true;
    const cacheKey = "admin-dashboard-overview";
    if (user?.id) {
      void readOfflineData<any>(user.id, cacheKey).then(cached => {
        if (!alive || !cached) return;
        setStats(cached.stats || initialStats);
        setRecentSubs(cached.recentSubs || []);
        setActivity(cached.activity || []);
        setLoading(false);
      }).catch(() => {});
    }
    const load = async () => {
      try {
        const [
          studentsRes, coursesRes, attemptsRes, gradingRes, activeRes,
          violationsRes, registrationsRes, paymentsRes, recentRes,
          activityRes, examsRes,
        ] = await Promise.all([
          supabase.from("profiles").select("id", { count: "exact", head: true }),
          supabase.from("courses").select("id", { count: "exact", head: true }),
          supabase.from("exam_attempts").select("id", { count: "exact", head: true }),
          supabase.from("exam_attempts").select("id", { count: "exact", head: true }).eq("status", "submitted"),
          supabase.from("exam_attempts").select("id", { count: "exact", head: true }).eq("status", "in_progress"),
          supabase.from("violations").select("id", { count: "exact", head: true }),
          supabase.from("profiles").select("id", { count: "exact", head: true }).eq("course_level", "pending"),
          supabase.from("payments").select("id", { count: "exact", head: true }).eq("status", "pending"),
          supabase.from("exam_attempts").select("id,user_id,submitted_at,exams(title,title_ar)").eq("status", "submitted").order("submitted_at", { ascending: false }).limit(5),
          supabase.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(6),
          supabase.from("exams").select("type"),
        ]);

        const examRows = examsRes.data || [];
        const recentRows = recentRes.data || [];
        const studentIds = Array.from(new Set(recentRows.map((row: any) => row.user_id).filter(Boolean)));
        const profilesRes = studentIds.length
          ? await supabase.from("profiles").select("user_id,full_name,email").in("user_id", studentIds)
          : { data: [] as any[] };
        const profiles = profilesRes.data || [];

        if (!alive) return;
        setStats({
          students: studentsRes.count || 0,
          courses: coursesRes.count || 0,
          exams: examRows.filter((exam: any) => !exam.type || exam.type === "exam").length,
          attempts: attemptsRes.count || 0,
          pendingGrading: gradingRes.count || 0,
          activeExams: activeRes.count || 0,
          violations: violationsRes.count || 0,
          pendingRegistrations: registrationsRes.count || 0,
          pendingPayments: paymentsRes.count || 0,
        });
        setRecentSubs(recentRows.map((row: any) => ({
          ...row,
          profiles: profiles.find((person: any) => person.user_id === row.user_id) || {},
        })));
        setActivity(activityRes.data || []);
        if (user?.id) void writeOfflineData(user.id, cacheKey, {
          stats: {
            students: studentsRes.count || 0, courses: coursesRes.count || 0,
            exams: examRows.filter((exam: any) => !exam.type || exam.type === "exam").length,
            attempts: attemptsRes.count || 0, pendingGrading: gradingRes.count || 0,
            activeExams: activeRes.count || 0, violations: violationsRes.count || 0,
            pendingRegistrations: registrationsRes.count || 0, pendingPayments: paymentsRes.count || 0,
          },
          recentSubs: recentRows.map((row: any) => ({ ...row, profiles: profiles.find((person: any) => person.user_id === row.user_id) || {} })),
          activity: activityRes.data || [],
        }).catch(() => {});
        setLoadError(false);
      } catch (error) {
        console.error("[admin-dashboard] failed to load overview:", error);
        if (alive) setLoadError(true);
      } finally {
        if (alive) setLoading(false);
      }
    };

    void load();
    const channel = supabase.channel("admin-dashboard-overview")
      .on("postgres_changes", { event: "*", schema: "public", table: "exam_attempts" }, () => { void load(); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "violations" }, () => { void load(); })
      .subscribe();

    return () => {
      alive = false;
      void supabase.removeChannel(channel);
    };
  }, [user?.id]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t("Good morning", "صباح الخير") : hour < 17 ? t("Good afternoon", "مساء الخير") : t("Good evening", "مساء النور");

  if (loading) {
    return (
      <div className="space-y-5 p-4 sm:p-6">
        <Skeleton className="h-32 rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[1,2,3,4].map(i => <Skeleton key={i} className="h-24 rounded-xl" />)}</div>
        <Skeleton className="h-52 rounded-2xl" />
      </div>
    );
  }

  const quickActions = [
    { to: "/admin/level-assignment", icon: UserPlus, label: t("Registrations", "التسجيلات"), tone: "#2563eb" },
    { to: "/admin/students", icon: Users, label: t("Students", "الطلاب"), tone: "#0d9488" },
    { to: "/admin/exams/create", icon: Plus, label: t("Create exam", "إنشاء اختبار"), tone: "#7c3aed" },
    { to: "/admin/live-classes", icon: Video, label: t("Live classes", "الفصول المباشرة"), tone: "#0891b2" },
    { to: "/admin/recordings", icon: Mic, label: t("Recordings", "التسجيلات"), tone: "#b45309" },
    { to: "/admin/payments", icon: CreditCard, label: t("Payments", "المدفوعات"), tone: "#e11d48" },
  ];

  return (
    <div className="min-h-full bg-[#f6f8f7]">
      <div className="space-y-6 p-4 sm:p-6 lg:p-8">
        <header className="flex flex-col gap-4 rounded-2xl px-5 py-6 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-7"
          style={{ background: `linear-gradient(120deg,${GREEN},${GREEN_LIGHT})` }}>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em]" style={{ color: GOLD }}>{greeting}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
              {profile?.full_name?.split(" ")[0] || t("Administrator", "المدير")}
            </h1>
            <p className="mt-1 text-sm text-white/65">{t("Tahleem Academy · Administration overview", "تعليم أكاديمية · نظرة عامة للإدارة")}</p>
          </div>
          <div className="flex items-center gap-2 self-start rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-medium text-white/80 sm:self-center">
            <Activity className="h-4 w-4" style={{ color: GOLD }} />
            {t("Administrative overview", "نظرة عامة إدارية")}
          </div>
        </header>

        {loadError && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {t("Some dashboard information could not be loaded. Please refresh the page.", "تعذر تحميل بعض بيانات لوحة التحكم. يرجى تحديث الصفحة.")}
          </div>
        )}

        <section>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-gray-900">{t("Academy overview", "نظرة عامة على الأكاديمية")}</h2>
              <p className="mt-0.5 text-xs text-gray-500">{t("A snapshot of key academy activity", "ملخص لأهم أنشطة الأكاديمية")}</p>
            </div>
            <span className="text-xs text-gray-400">{t("Live overview", "ملخص مباشر")}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <MetricCard icon={Users} label={t("Registered profiles", "الملفات المسجلة")} value={stats.students} to="/admin/students" tone="#2563eb" />
            <MetricCard icon={BookOpen} label={t("Courses", "الدورات")} value={stats.courses} to="/admin/courses" tone="#b45309" />
            <MetricCard icon={ClipboardList} label={t("Exams", "الاختبارات")} value={stats.exams} to="/admin/exams" tone="#7c3aed" />
            <MetricCard icon={TrendingUp} label={t("Exam attempts", "محاولات الاختبار")} value={stats.attempts} to="/admin/grading" tone="#0d9488" />
          </div>
        </section>

        <section className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
          <Card className="border-gray-200/80 shadow-sm">
            <CardContent className="p-4 sm:p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-gray-900">{t("Requires attention", "يتطلب المتابعة")}</h2>
                  <p className="mt-0.5 text-xs text-gray-500">{t("Items waiting for an administrator", "عناصر بانتظار إجراء إداري")}</p>
                </div>
                <AlertCircle className="h-5 w-5 text-amber-500" />
              </div>
              <div className="space-y-2">
                <ActionRow to="/admin/level-assignment" icon={GraduationCap} title={t("Pending registrations", "التسجيلات المعلقة")} detail={t("Students awaiting level assignment", "طلاب بانتظار تحديد المستوى")} count={stats.pendingRegistrations} tone="#2563eb" />
                <ActionRow to="/admin/grading" icon={CheckSquare} title={t("Submissions to grade", "تقديمات بانتظار التصحيح")} detail={t("Submitted exam attempts", "محاولات اختبار تم تسليمها")} count={stats.pendingGrading} tone="#d97706" />
                <ActionRow to="/admin/payments" icon={CreditCard} title={t("Pending payments", "المدفوعات المعلقة")} detail={t("Payments awaiting review", "مدفوعات بانتظار المراجعة")} count={stats.pendingPayments} tone="#e11d48" />
                <ActionRow to="/admin/proctoring" icon={AlertCircle} title={t("Exam violations", "مخالفات الاختبارات")} detail={t("Recorded proctoring events", "أحداث المراقبة المسجلة")} count={stats.violations} tone="#7c3aed" />
                {stats.pendingRegistrations + stats.pendingGrading + stats.pendingPayments + stats.violations === 0 && (
                  <div className="rounded-xl border border-dashed border-gray-200 px-4 py-8 text-center">
                    <CheckSquare className="mx-auto h-7 w-7 text-emerald-600" />
                    <p className="mt-2 text-sm font-semibold text-gray-700">{t("All caught up", "كل شيء محدث")}</p>
                    <p className="mt-1 text-xs text-gray-500">{t("There are no outstanding items in these queues.", "لا توجد عناصر معلقة في قوائم المتابعة.")}</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="border-gray-200/80 shadow-sm">
            <CardContent className="p-4 sm:p-5">
              <div className="mb-4">
                <h2 className="text-base font-bold text-gray-900">{t("Quick access", "وصول سريع")}</h2>
                <p className="mt-0.5 text-xs text-gray-500">{t("Frequently used administration pages", "الصفحات الإدارية الأكثر استخداماً")}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {quickActions.map(action => (
                  <Link key={action.to} to={action.to} className="flex min-h-20 items-center gap-2.5 rounded-xl border border-gray-100 bg-gray-50/70 p-3 transition-colors hover:border-gray-200 hover:bg-white">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ background: action.tone + "14", color: action.tone }}>
                      <action.icon className="h-4 w-4" />
                    </span>
                    <span className="text-xs font-semibold leading-snug text-gray-700">{action.label}</span>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>

        <section className="grid gap-5 xl:grid-cols-2">
          <Card className="border-gray-200/80 shadow-sm">
            <CardContent className="p-0">
              <div className="flex items-center justify-between border-b border-gray-100 px-4 py-4 sm:px-5">
                <div>
                  <h2 className="text-base font-bold text-gray-900">{t("Recent submissions", "أحدث التقديمات")}</h2>
                  <p className="mt-0.5 text-xs text-gray-500">{t("Latest exams awaiting grading", "أحدث الاختبارات بانتظار التصحيح")}</p>
                </div>
                <Link to="/admin/grading" className="text-xs font-semibold text-emerald-800 hover:underline">{t("View queue", "عرض القائمة")}</Link>
              </div>
              {recentSubs.length ? (
                <div className="divide-y divide-gray-50">
                  {recentSubs.map(sub => (
                    <Link key={sub.id} to="/admin/grading" className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-gray-50 sm:px-5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700"><ClipboardList className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-gray-800" dir="auto">{language === "ar" ? sub.exams?.title_ar || sub.exams?.title : sub.exams?.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-gray-500">{sub.profiles?.full_name || sub.profiles?.email || "—"}</span>
                      </span>
                      <span className="shrink-0 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700">{t("To grade", "للتصحيح")}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="px-5 py-8 text-center text-sm text-gray-500">{t("No recent submissions waiting for grading.", "لا توجد تقديمات حديثة بانتظار التصحيح.")}</p>
              )}
            </CardContent>
          </Card>

          <Card className="border-gray-200/80 shadow-sm">
            <CardContent className="p-0">
              <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-4 sm:px-5">
                <Activity className="h-4 w-4 text-gray-400" />
                <div>
                  <h2 className="text-base font-bold text-gray-900">{t("Recent activity", "النشاط الأخير")}</h2>
                  <p className="mt-0.5 text-xs text-gray-500">{t("Latest recorded administrative events", "أحدث الأحداث الإدارية المسجلة")}</p>
                </div>
              </div>
              {activity.length ? (
                <div className="divide-y divide-gray-50">
                  {activity.map(log => (
                    <div key={log.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: GREEN }} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-gray-700">{log.action}</p>
                        {log.entity_type && <p className="mt-0.5 text-xs text-gray-400">{log.entity_type}</p>}
                      </div>
                      <time className="shrink-0 text-[11px] text-gray-400 tabular-nums">{formatActivityTime(log.created_at)}</time>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="px-5 py-8 text-center text-sm text-gray-500">{t("No recent activity recorded.", "لا يوجد نشاط حديث مسجل.")}</p>
              )}
            </CardContent>
          </Card>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-xs text-gray-500">
          <span>{t("Live exam sessions", "جلسات الاختبار المباشرة")}: <strong className="font-semibold text-gray-800 tabular-nums">{stats.activeExams.toLocaleString()}</strong></span>
          <Link to="/admin/analytics" className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline">{t("Open site analytics", "فتح إحصائيات الموقع")} <ArrowUpRight className="h-3.5 w-3.5" /></Link>
        </div>
      </div>
    </div>
  );
}
