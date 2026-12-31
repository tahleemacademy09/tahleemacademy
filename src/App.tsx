/* ═══════════════════════════════════════════════════════════════════════════════
   App.tsx — Tahleem Academy
   Routing configuration with lazy-loaded pages
═══════════════════════════════════════════════════════════════════════════════*/
import { lazy, Suspense, useEffect, useRef } from "react";
import { lazyRoute, preloadGroups } from "@/lib/routePreload";
import { preloadRoutes } from "@/lib/routeLoaders";
import { useAuth } from "@/contexts/AuthContext";
import Maintenance from "@/pages/Maintenance";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useParams } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { LanguageProvider } from "@/contexts/LanguageContext";
import ProtectedRoute from "@/components/layout/ProtectedRoute";
import WithSignOut from "@/components/layout/WithSignOut";
import DashboardLayout from "@/components/layout/DashboardLayout";
import TeacherLayout from "@/components/layout/TeacherLayout";
import PublicLayout from "@/components/layout/PublicLayout";
import NotFound from "@/pages/NotFound";
import IdleWarningModal from "@/components/IdleWarningModal";
import UpdateAvailableBanner from "@/components/UpdateAvailableBanner";
import AppUpdateBanner from "@/components/AppUpdateBanner";
import ForceUpdateGate from "@/components/ForceUpdateGate";
import OtaUpdateBanner from "@/components/OtaUpdateBanner";
import ErrorBoundary from "@/components/ErrorBoundary";
import DiagnosticsPanel from "@/components/dev/DiagnosticsPanel";
import TasjeelGuard from "@/components/TasjeelGuard";
import { LiveClassProvider } from "@/contexts/LiveClassContext";
import RecordingPlayerProvider from "@/contexts/RecordingPlayerContext";
const GlobalClassroomOverlay = lazy(() => import("./components/classroom/GlobalClassroomOverlay"));
import AppNotifications from "@/components/AppNotifications";
import ClassRingListener from "@/components/ClassRingListener";
import { useAppStateRestore } from "@/hooks/useAppStateRestore";
import { usePageViewTracking } from "@/hooks/usePageViewTracking";
import { setNavigateRef } from "@/lib/nativeApp";
import { useNotificationNavigator } from "@/hooks/useNotificationNavigator";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useLocation } from "react-router-dom";
import { useLiveClass } from "@/contexts/LiveClassContext";
import OfflineStatusBanner from "@/components/OfflineStatusBanner";
import OfflineQueryCacheGate from "@/components/OfflineQueryCacheGate";

// ── Public pages ───────────────────────────────────────────────────────────
const loadIndex = () => import("./pages/Index");
const Index                = lazy(loadIndex);
// Homepage: begin fetching its code now, in parallel, rather than after first render.
if (typeof window !== "undefined" && window.location.pathname === "/") loadIndex();
const Login                = lazy(() => import("./pages/Login"));
const AdminLogin           = lazy(() => import("./pages/AdminLogin"));
const Register             = lazy(() => import("./pages/Register"));
const RegisterContinue     = lazy(() => import("./pages/RegisterContinue"));
const RegistrationComplete = lazy(() => import("./pages/RegistrationComplete"));
const ResetPassword        = lazy(() => import("./pages/ResetPassword"));
const ForceChangePassword  = lazy(() => import("./pages/ForceChangePassword"));
const About                = lazy(() => import("./pages/About"));
const Courses              = lazy(() => import("./pages/Courses"));
const Contact              = lazy(() => import("./pages/Contact"));
const ContactInbox         = lazy(() => import("./pages/admin/ContactInbox"));
const RecordingsPage       = lazy(() => import("./pages/RecordingsPage"));
const LiveQuiz             = lazy(() => import("./pages/LiveQuiz"));
const Pricing              = lazy(() => import("./pages/Pricing"));
const LegalPage            = lazy(() => import("./pages/LegalPage"));
const GuestClassroom       = lazy(() => import("./pages/public/GuestClassroom"));
const JoinClass            = lazy(() => import("./pages/public/JoinClass"));
const LiveClasses          = lazy(() => import("./pages/public/LiveClasses"));

// ── Student pages ──────────────────────────────────────────────────────────
const StudentDashboard    = lazyRoute("student", () => import("./pages/student/StudentDashboard"));
const StudentSeerahPage   = lazyRoute("student", () => import("./pages/student/StudentSeerahPage"));
const StudentExams        = lazyRoute("student", () => import("./pages/student/StudentExams"));
const StudentOralExams    = lazyRoute("student", () => import("./pages/student/StudentOralExams"));
const ExamRegistration    = lazyRoute("student", () => import("./pages/student/ExamRegistration"));
const SubjectRegistration = lazyRoute("student", () => import("./pages/student/SubjectRegistration"));
const ExamTaking          = lazyRoute("student", () => import("./pages/student/ExamTaking"));
const ProfileSettings     = lazyRoute("student", () => import("./pages/student/ProfileSettings"));
const StudentApp          = lazyRoute("student", () => import("./pages/student/StudentApp"));
const ExamResults         = lazyRoute("student", () => import("./pages/student/ExamResults"));
const PreExamVerification = lazyRoute("student", () => import("./pages/student/PreExamVerification"));
const ReportCard          = lazyRoute("student", () => import("./pages/student/ReportCard"));
const Majlis              = lazyRoute("student", () => import("./pages/student/Majlis"));
const RecitationTest      = lazyRoute("student", () => import("./pages/student/RecitationTest"));
const LearningHub         = lazyRoute("student", () => import("./pages/student/LearningHub"));
const CourseView          = lazyRoute("student", () => import("./pages/student/CourseView"));
const SubjectView         = lazyRoute("student", () => import("./pages/student/SubjectView"));
const Onboarding          = lazyRoute("student", () => import("./pages/student/Onboarding"));
const EntranceExamTaking  = lazyRoute("student", () => import("./pages/student/EntranceExamTaking"));
const EntranceExamResume  = lazyRoute("student", () => import("./pages/student/EntranceExamResume"));
const EntranceResults     = lazyRoute("student", () => import("./pages/student/EntranceResults"));
const RevisionHub         = lazyRoute("student", () => import("./pages/student/RevisionHub"));
const QuranPage               = lazyRoute("student", () => import("./pages/student/QuranPage"));
const HifdhPage              = lazyRoute("student", () => import("./pages/student/HifdhPage"));
const HifdhProgramHome        = lazyRoute("student", () => import("./pages/student/HifdhProgramHome"));
const HifdhDailyRevisionPage = lazyRoute("student", () => import("./pages/student/HifdhDailyRevisionPage"));
const RevisionRoom           = lazyRoute("student", () => import("./pages/student/RevisionRoom"));
const RecordingPlayer     = lazyRoute("student", () => import("./pages/student/RecordingPlayer"));
const EnrollmentPayment   = lazyRoute("student", () => import("./pages/student/EnrollmentPayment"));
const TasjeelAwaitingLevel = lazyRoute("student", () => import("./pages/student/TasjeelAwaitingLevel"));
const RecitationSession    = lazyRoute("student", () => import("./pages/student/RecitationSession"));
const StudentTimetable     = lazyRoute("student", () => import("./pages/student/StudentTimetable"));
const LiveNow              = lazyRoute("student", () => import("./pages/student/LiveNow"));
const StudentAssignments   = lazyRoute("student", () => import("./pages/student/StudentAssignments"));
const ProgressHub          = lazyRoute("student", () => import("./pages/student/ProgressHub"));
const StudentSupport       = lazyRoute("student", () => import("./pages/student/StudentSupport"));
const AdhkaarPage          = lazyRoute("student", () => import("./pages/student/AdhkaarPage"));
const AdminQuranPage        = lazyRoute("admin", () => import("./pages/student/QuranPage"));
const AdminAdhkaarPage      = lazyRoute("admin", () => import("./pages/student/AdhkaarPage"));
const TeacherQuranPage      = lazyRoute("teacher", () => import("./pages/student/QuranPage"));
const TeacherAdhkaarPage    = lazyRoute("teacher", () => import("./pages/student/AdhkaarPage"));

// ── Musabaqah ──────────────────────────────────────────────────────────────
// Hub:  inside DashboardLayout → shows Quiz vs Recitation choice cards
// Page: standalone full-screen route → the actual Qur'an recitation competition
const MusabaqahHub   = lazyRoute("student", () => import("./pages/student/MusabaqahHub"));
const QuizMusabaqahHub = lazyRoute("student", () => import("./pages/student/QuizMusabaqahHub"));
import RamadanPrograms from "./pages/RamadanPrograms";
import ReadingClass from "./pages/ReadingClass";
// The "New registration" notification links here.
function MusabaqahRegistrationsRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/musabaqah/general/${id}/registrations`} replace />;
}
function QuranMusabaqahRedirect() {
  const { hasRole } = useAuth();
  const staff = hasRole("admin") || hasRole("teacher");
  return <Navigate to={staff ? "/musabaqah/quran" : "/student/musabaqah/quran"} replace />;
}
// Qur'an Musabaqah: short pre-live setup (staff) + Qur'an-only list (students). Both hand off to the general live room.
const QuranMusabaqahSetup = lazyRoute("admin", () => import("./pages/admin/QuranMusabaqahSetup"));
const StudentGeneralMusabaqahRegister = lazyRoute("student", () => import("./pages/student/GeneralMusabaqahRegister"));
const StudentQuranMusabaqahList = () => <StudentGeneralMusabaqahRegister {...({ variant: "quran" } as any)} />;
const SubjectMusabaqahSetup       = lazyRoute("admin", () => import("./pages/admin/SubjectMusabaqahSetup"));
const QuranRegistrationsReview    = () => <QuranMusabaqahSetup {...({ view: "registrations" } as any)} />;
const SubjectRegistrationsReview  = () => <SubjectMusabaqahSetup {...({ view: "registrations" } as any)} />;
const GeneralMusabaqahEventDetail = lazyRoute("admin", () => import("./pages/admin/GeneralMusabaqahEventDetail"));
const GeneralMusabaqahRegister    = lazyRoute("student", () => import("./pages/student/GeneralMusabaqahRegister"));
const GeneralMusabaqahWaitingRoom = lazyRoute("student", () => import("./pages/student/GeneralMusabaqahWaitingRoom"));
const GeneralMusabaqahResult      = lazyRoute("student", () => import("./pages/student/GeneralMusabaqahResult"));
const GeneralMusabaqahEventLeaderboard = lazy(() => import("./pages/student/GeneralMusabaqahEventLeaderboard"));
const MusabaqahOverallLeaderboard      = lazy(() => import("./pages/student/MusabaqahOverallLeaderboard"));
const GeneralMusabaqahExamRoom    = lazy(() => import("./pages/GeneralMusabaqahExamRoom"));
const MusabaqahLive               = lazy(() => import("./pages/live/MusabaqahLive"));

// ── Admin pages ────────────────────────────────────────────────────────────
const AdminDashboard        = lazyRoute("admin", () => import("./pages/admin/AdminDashboard"));
const SubjectManagement     = lazyRoute("admin", () => import("./pages/admin/SubjectManagement"));
const CourseManagement      = lazyRoute("admin", () => import("./pages/admin/CourseManagement"));
const SyllabusManager       = lazyRoute("admin", () => import("./pages/admin/SyllabusManager"));
const TimetableManagement   = lazyRoute("admin", () => import("./pages/admin/TimetableManagement"));
const ExamTimetableManagement = lazyRoute("admin", () => import("./pages/admin/ExamTimetableManagement"));
const ExamManager           = lazyRoute("admin", () => import("./pages/admin/ExamManager"));
const ExamLiveMonitor       = lazyRoute("admin", () => import("./pages/admin/ExamLiveMonitor"));
const ExamEditor            = lazyRoute("admin", () => import("./pages/admin/ExamEditor"));
const GradingPage           = lazyRoute("admin", () => import("./pages/admin/GradingPage"));
const QuestionBank          = lazyRoute("admin", () => import("./pages/admin/QuestionBank"));
const ProctoringDashboard   = lazyRoute("admin", () => import("./pages/admin/ProctoringDashboard"));
const EntranceExamAdmin     = lazyRoute("admin", () => import("./pages/admin/EntranceExamAdmin"));
const ViewAsStudent         = lazyRoute("admin", () => import("./pages/admin/ViewAsStudent"));
const RecordingManagement   = lazyRoute("admin", () => import("./pages/admin/RecordingManagement"));
const LiveClassManagement   = lazyRoute("admin", () => import("./pages/admin/LiveClassManagement"));
const MajlisModeration      = lazyRoute("admin", () => import("./pages/admin/MajlisModeration"));const NotificationManagement = lazyRoute("admin", () => import("./pages/admin/NotificationManagement"));
const SupportTickets        = lazyRoute("admin", () => import("./pages/admin/SupportTickets"));
const PaymentManagement     = lazyRoute("admin", () => import("./pages/admin/PaymentManagement"));
const TeacherPayments       = lazyRoute("admin", () => import("./pages/admin/TeacherPayments"));
const AcademicCalendar      = lazyRoute("admin", () => import("./pages/admin/AcademicCalendar"));
const PaymentSettings       = lazyRoute("admin", () => import("./pages/admin/PaymentSettings.tsx"));
const PublicClassManagement = lazyRoute("admin", () => import("./pages/admin/PublicClassManagement"));
const HifdhAdminReview      = lazyRoute("admin", () => import("./pages/admin/HifdhAdminReview"));
const HifdhRevisionTracker  = lazyRoute("admin", () => import("./pages/admin/HifdhRevisionTracker"));
const HifdhProgramAdmin      = lazyRoute("admin", () => import("./pages/admin/HifdhProgramAdmin"));
const HifdhHub               = lazyRoute("admin", () => import("./pages/admin/HifdhHub"));
const QuranRecitationAdmin  = lazyRoute("admin", () => import("./pages/admin/QuranRecitationAdmin"));
const LetterAudioRecorder   = lazyRoute("admin", () => import("./pages/admin/LetterAudioRecorder"));
const AdminRecitationSession = lazyRoute("admin", () => import("./pages/admin/RecitationSession"));
const LevelSubjectMapping   = lazyRoute("admin", () => import("./pages/admin/LevelSubjectMapping"));
const LevelManagement       = lazyRoute("admin", () => import("./pages/admin/LevelManagement"));
// Merged hub pages — group several of the above into one tabbed page so
// related admin functions are accessed together instead of being split
// across separate settings screens. The individual routes below still
// exist and render these hubs (with the matching tab pre-selected) so no
// existing links break.
const RegistrationHub       = lazyRoute("admin", () => import("./pages/admin/RegistrationHub"));
const StudentsHub           = lazyRoute("admin", () => import("./pages/admin/StudentsHub"));
const AdminSettings         = lazyRoute("admin", () => import("./pages/admin/AdminSettings"));
const AppReleases           = lazyRoute("admin", () => import("./pages/admin/AppReleases"));
const SiteAnalytics         = lazyRoute("admin", () => import("./pages/admin/SiteAnalytics"));

// ── Auth callback ──────────────────────────────────────────────────────────
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
// ── Teacher pages ──────────────────────────────────────────────────────────
const TeacherDashboard       = lazyRoute("teacher", () => import("./pages/teacher/TeacherDashboard"));
const TeacherStudentsHub     = lazyRoute("teacher", () => import("./pages/teacher/TeacherStudentsHub"));
const TeacherTeachingHub     = lazyRoute("teacher", () => import("./pages/teacher/TeacherTeachingHub"));
const TeacherAssessmentsHub  = lazyRoute("teacher", () => import("./pages/teacher/TeacherAssessmentsHub"));
const TeacherStudents        = lazyRoute("teacher", () => import("./pages/teacher/TeacherStudents"));
const TeacherPrivateStudents = lazyRoute("teacher", () => import("./pages/teacher/TeacherPrivateStudents"));
const TeacherSubjects        = lazyRoute("teacher", () => import("./pages/teacher/TeacherSubjects"));
const TeacherClasses         = lazyRoute("teacher", () => import("./pages/teacher/TeacherClasses"));
const TeacherAnnouncements   = lazyRoute("teacher", () => import("./pages/teacher/TeacherAnnouncements"));
const TeacherAttendance      = lazyRoute("teacher", () => import("./pages/teacher/TeacherAttendance"));
const TeacherExamsPage       = lazyRoute("teacher", () => import("./pages/teacher/TeacherExamsPage"));
const TeacherOralExams       = lazyRoute("teacher", () => import("./pages/teacher/TeacherOralExams"));
const TeacherResults         = lazyRoute("teacher", () => import("./pages/teacher/TeacherResults"));
const TeacherSettings        = lazyRoute("teacher", () => import("./pages/teacher/TeacherSettings"));
const TeacherRecordings      = lazyRoute("teacher", () => import("./pages/teacher/TeacherRecordings"));
const TeacherRecitation      = lazyRoute("teacher", () => import("./pages/teacher/TeacherRecitation"));
const TeacherTranscript      = lazyRoute("teacher", () => import("./pages/teacher/TeacherTranscript"));
const TeacherPrivateSessions = lazyRoute("teacher", () => import("./pages/teacher/TeacherPrivateSessions"));
const TeacherGrading         = lazyRoute("teacher", () => import("./pages/teacher/TeacherGrading"));
const TeacherTimetable       = lazyRoute("teacher", () => import("./pages/teacher/TeacherTimetable"));
const TeacherPublicClasses   = lazyRoute("teacher", () => import("./pages/teacher/TeacherPublicClasses"));
const TeacherHifdhReview     = lazyRoute("teacher", () => import("./pages/teacher/TeacherHifdhReview"));
const TeacherHifdhProgram    = lazyRoute("teacher", () => import("./pages/teacher/TeacherHifdhProgram"));
const TeacherHifdhLive       = lazyRoute("teacher", () => import("./pages/teacher/TeacherHifdhLive"));
const TeacherHifdhPlanBuilder = lazyRoute("teacher", () => import("./pages/teacher/TeacherHifdhPlanBuilder"));
const TeacherMajlis          = lazyRoute("teacher", () => import("./pages/teacher/TeacherMajlis"));
const TeacherSupport         = lazyRoute("teacher", () => import("./pages/teacher/TeacherSupport"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,          // 60s before background refetch
      gcTime: 10 * 60_000,        // keep visited pages' data 10 min so going back is instant
      retry: 1,                   // only 1 retry on network error
      refetchOnWindowFocus: false, // avoid re-fetching on every tab focus
    },
  },
});

// Set VITE_MAINTENANCE=true in Vercel env to show the maintenance screen to everyone.
// Developer bypass: open the site once with ?bypass=1 (remembered in this browser).
const MAINTENANCE = import.meta.env.VITE_MAINTENANCE === "true";
if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("bypass") === "1") {
  try { localStorage.setItem("tahleem-maint-bypass", "1"); } catch {}
}
const maintenanceBypassed = () => {
  try { return localStorage.getItem("tahleem-maint-bypass") === "1"; } catch { return false; }
};

const AppMain = () => (
  <QueryClientProvider client={queryClient}>
    <LanguageProvider>
      <AuthProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <ForceUpdateGate>
          <OfflineQueryCacheGate>
          <BrowserRouter>
      <OfflineStatusBanner />
      <PageViewTracker />
      <RoutePreloader />
            <RecordingPlayerProvider>
            <LiveClassProvider>
      <AppStateRestorer />
            <ErrorBoundary>
              <AppNotifications />
              <ClassRingListener />
              <IdleWarningModal />
              <UpdateAvailableBanner />
              <AppUpdateBanner />
              <OtaUpdateBanner />
              <DiagnosticsPanel />
              <Suspense fallback={
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
                  <div style={{ width: 32, height: 32, borderRadius: "50%", border: "3px solid #064E3B", borderTopColor: "transparent", animation: "spin .7s linear infinite" }} />
                  <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
                </div>
              }>
                <Routes>
                  {/* Public layout */}
                  <Route element={<PublicLayout />}>
                    <Route path="/"               element={<Index />} />
                    {/* Public Ramadan programme preview; no Tahleem account required */}
                    <Route path="/ramadan"          element={<RamadanPrograms />} />
                    {/* Pre-Ramadan basic Quran reading class: public registration, countdown and schedule */}
                    <Route path="/reading-class"    element={<ReadingClass />} />
                    <Route path="/courses"        element={<Courses />} />
                    <Route path="/about"          element={<About />} />
                    <Route path="/contact"        element={<Contact />} />
                    <Route path="/pricing"        element={<Pricing />} />
                    <Route path="/privacy-policy" element={<LegalPage type="privacy" />} />
                    <Route path="/terms"          element={<LegalPage type="terms" />} />
                    <Route path="/login"          element={<Login />} />
                    <Route path="/register"       element={<Register />} />
                    <Route path="/reset-password" element={<ResetPassword />} />
                    <Route path="/change-password" element={<ForceChangePassword />} />
                  </Route>

                  <Route path="/admin-secure" element={<AdminLogin />} />

                  <Route path="/auth/register-continue" element={<WithSignOut><RegisterContinue /></WithSignOut>} />
                  <Route path="/auth/callback"          element={<AuthCallback />} />
                  <Route path="/registration-complete"  element={<RegistrationComplete />} />

                  {/* ── Standalone full-screen routes (no sidebar) ──────── */}
                  {/* Keep existing quiz unchanged */}
                  <Route path="/live-quiz" element={<ProtectedRoute><LiveQuiz /></ProtectedRoute>} />
                  {/* New: Qur'an recitation competition — full-screen like /live-quiz */}
                  {/* The Qur'an Musabaqah now runs on the SAME live room, flow and screens as every other subject
                      (only the question format differs). The retired legacy arena is no longer routed. */}
                  <Route path="/musabaqah/recitation" element={<ProtectedRoute><QuranMusabaqahRedirect /></ProtectedRoute>} />
                  <Route path="/musabaqah/quiz" element={<ProtectedRoute><QuizMusabaqahHub /></ProtectedRoute>} />
                  <Route path="/musabaqah/quran"     element={<ProtectedRoute><QuranMusabaqahSetup /></ProtectedRoute>} />
                  <Route path="/musabaqah/quran/:id" element={<ProtectedRoute><QuranMusabaqahSetup /></ProtectedRoute>} />
                  <Route path="/musabaqah/quran/:id/registrations" element={<ProtectedRoute><QuranRegistrationsReview /></ProtectedRoute>} />
                  {/* General Subject Musabaqah — same shape as the Qur'an one: list → wizard (/new) → pre-live (/:id) → live room (/:id/exam). */}
                  <Route path="/admin/musabaqah/general/:id" element={<ProtectedRoute><MusabaqahRegistrationsRedirect /></ProtectedRoute>} />
                  <Route path="/musabaqah/general"     element={<ProtectedRoute><SubjectMusabaqahSetup /></ProtectedRoute>} />
                  <Route path="/musabaqah/general/:id" element={<ProtectedRoute><SubjectMusabaqahSetup /></ProtectedRoute>} />
                  <Route path="/musabaqah/general/:id/registrations" element={<ProtectedRoute><SubjectRegistrationsReview /></ProtectedRoute>} />
                  <Route path="/musabaqah/general/:id/editor" element={<ProtectedRoute><GeneralMusabaqahEventDetail /></ProtectedRoute>} />
                  <Route path="/student/musabaqah/general/:id/waiting" element={<ProtectedRoute><GeneralMusabaqahWaitingRoom /></ProtectedRoute>} />
                  <Route path="/student/musabaqah/general/:id/result"  element={<ProtectedRoute><GeneralMusabaqahResult /></ProtectedRoute>} />
                  <Route path="/student/musabaqah/general/:id/leaderboard" element={<ProtectedRoute><GeneralMusabaqahEventLeaderboard /></ProtectedRoute>} />
                  <Route path="/musabaqah/general/leaderboard"         element={<ProtectedRoute><MusabaqahOverallLeaderboard /></ProtectedRoute>} />
                  {/* The ONE live room for Qur'an and subject competitions (judge, contestant and spectator). The previous room stays as a fallback. */}
                  <Route path="/musabaqah/general/:id/exam"           element={<ProtectedRoute><MusabaqahLive /></ProtectedRoute>} />
                  <Route path="/musabaqah/general/:id/exam-classic"   element={<ProtectedRoute><GeneralMusabaqahExamRoom /></ProtectedRoute>} />

                  {/* Public quiz — no login needed; guests join a room with a code */}
                  <Route path="/quiz" element={<LiveQuiz />} />

                  {/* Public Live Classes */}
                  <Route path="/live"                       element={<LiveClasses />} />
                  <Route path="/public/classes"             element={<LiveClasses />} />
                  <Route path="/live/:roomCode"             element={<JoinClass />} />
                  <Route path="/public/join/:roomCode"      element={<JoinClass />} />
                  <Route path="/live/:roomCode/classroom"   element={<GuestClassroom />} />
                  <Route path="/public/classroom/:roomCode" element={<GuestClassroom />} />

                  <Route path="/recordings/:recordingId" element={<ProtectedRoute><RecordingPlayer /></ProtectedRoute>} />

                  {/* ── Student routes (inside DashboardLayout) ─────────── */}
                  {/* TasjeelGuard blocks dashboard access for mid-registration students */}
                  <Route element={<ProtectedRoute><TasjeelGuard><DashboardLayout role="student" /></TasjeelGuard></ProtectedRoute>}>
                    <Route path="/student"                     element={<StudentDashboard />} />
                    {/* Keep legacy notification links working */}
                    <Route path="/student/dashboard"            element={<Navigate to="/student" replace />} />
                    <Route path="/student/seerah"               element={<StudentSeerahPage />} />
                    <Route path="/student/quran"                element={<QuranPage />} />
                    <Route path="/student/adhkaar"              element={<AdhkaarPage />} />
                    <Route path="/student/courses"             element={<LearningHub />} />
                    <Route path="/student/learning-hub"         element={<LearningHub />} />
                    <Route path="/student/courses/:courseId"   element={<LearningHub />} />
                    <Route path="/student/subjects/:subjectId" element={<SubjectView />} />
                    <Route path="/student/exams"               element={<StudentExams />} />
                    <Route path="/student/exams/:examId"        element={<StudentExams />} />
                    <Route path="/student/oral-exams"          element={<StudentOralExams />} />
                    <Route path="/student/exams/register"      element={<ExamRegistration />} />
                    <Route path="/student/register-subjects"   element={<SubjectRegistration />} />
                    <Route path="/student/transcripts"         element={<ProgressHub />} />
                    <Route path="/student/report-card"         element={<ProgressHub />} />
                    <Route path="/student/report-card/:userId" element={<ReportCard />} />
                    <Route path="/student/majlis"              element={<Majlis />} />
                    <Route path="/student/live-classes"        element={<LearningHub defaultTab="live" />} />
                    <Route path="/student/revision"            element={<RevisionHub />} />
                    <Route path="/student/hifdh"               element={<HifdhDailyRevisionPage />} />
                    <Route path="/student/hifdh-daily"         element={<HifdhDailyRevisionPage />} />
                    <Route path="/student/hifdh-program"       element={<HifdhProgramHome />} />
                    <Route path="/student/revision/:subjectId" element={<RevisionRoom />} />
                    <Route path="/student/timetable"           element={<StudentTimetable />} />
                    <Route path="/student/live-now"            element={<LiveNow />} />
                    <Route path="/student/assignments"         element={<StudentAssignments />} />
                    <Route path="/student/attendance"          element={<ProgressHub />} />
                    <Route path="/student/support"             element={<StudentSupport />} />
                    <Route path="/student/profile"             element={<ProfileSettings />} />
                    <Route path="/student/app"                 element={<StudentApp />} />
                    <Route path="/student/enrollment-payment"  element={<EnrollmentPayment />} />
                    {/* Hub: choose between Quiz Arena or Recitation Competition */}
                    <Route path="/student/musabaqah"           element={<StudentQuranMusabaqahList />} />
                    <Route path="/student/ramadan"             element={<RamadanPrograms />} />
                    <Route path="/student/musabaqah/general"   element={<GeneralMusabaqahRegister />} />
                    <Route path="/student/musabaqah/quran"     element={<StudentQuranMusabaqahList />} />
                  </Route>

                  {/* Student standalone */}
                  <Route path="/student/exam-verify/:examId"         element={<ProtectedRoute><PreExamVerification /></ProtectedRoute>} />
                  <Route path="/student/exam/:attemptId"             element={<ProtectedRoute><ExamTaking /></ProtectedRoute>} />
                  <Route path="/student/results/:attemptId"          element={<ProtectedRoute><ExamResults /></ProtectedRoute>} />
                  <Route path="/onboarding"                          element={<ProtectedRoute><WithSignOut><Onboarding /></WithSignOut></ProtectedRoute>} />
                  <Route path="/student/recitation-test"             element={<ProtectedRoute><WithSignOut><RecitationTest /></WithSignOut></ProtectedRoute>} />
                  <Route path="/student/entrance-exam/:attemptId"    element={<ProtectedRoute><EntranceExamTaking /></ProtectedRoute>} />
                  <Route path="/student/entrance-exam"              element={<ProtectedRoute><WithSignOut><EntranceExamResume /></WithSignOut></ProtectedRoute>} />
                  <Route path="/student/entrance-results/:attemptId" element={<ProtectedRoute><WithSignOut><EntranceResults /></WithSignOut></ProtectedRoute>} />
                  <Route path="/student/awaiting-level"              element={<ProtectedRoute><WithSignOut><TasjeelAwaitingLevel /></WithSignOut></ProtectedRoute>} />
                  <Route path="/student/recitation-session"          element={<ProtectedRoute><RecitationSession /></ProtectedRoute>} />

                  {/* ── Teacher routes ── */}
                  <Route element={<ProtectedRoute requiredRole="teacher"><TeacherLayout /></ProtectedRoute>}>
                    <Route path="/teacher"                  element={<TeacherDashboard />} />
                    <Route path="/teacher/quran"           element={<TeacherQuranPage />} />
                    <Route path="/teacher/adhkaar"         element={<TeacherAdhkaarPage />} />
                    <Route path="/teacher/app"            element={<StudentApp />} />
                    <Route path="/teacher/teaching-hub"    element={<TeacherTeachingHub />} />
                    <Route path="/teacher/students-hub"    element={<TeacherStudentsHub />} />
                    <Route path="/teacher/assessments-hub" element={<TeacherAssessmentsHub />} />
                    <Route path="/teacher/classes"          element={<TeacherClasses />} />
                    <Route path="/teacher/timetable"        element={<TeacherTimetable />} />
                    <Route path="/teacher/subjects"         element={<TeacherSubjects />} />
                    <Route path="/teacher/recordings"       element={<TeacherRecordings />} />
                    <Route path="/teacher/public-classes"   element={<TeacherPublicClasses />} />
                    <Route path="/teacher/students"         element={<TeacherStudents />} />
                    <Route path="/teacher/private-students" element={<TeacherPrivateStudents />} />
                    <Route path="/teacher/private-sessions" element={<TeacherPrivateSessions />} />
                    <Route path="/teacher/attendance"       element={<TeacherAttendance />} />
                    <Route path="/teacher/announcements"    element={<TeacherAnnouncements />} />
                    <Route path="/teacher/exams"            element={<TeacherExamsPage />} />
                    {/* Live monitor is admin-only now — teachers no longer get the button or the route. */}
                    <Route path="/teacher/oral-exams"       element={<TeacherOralExams />} />
                    <Route path="/teacher/exams/create"     element={<ExamEditor />} />
                    <Route path="/teacher/exams/:examId/edit" element={<ExamEditor />} />
                    <Route path="/teacher/grading"          element={<TeacherGrading />} />
                    <Route path="/teacher/results"          element={<TeacherResults />} />
                    <Route path="/teacher/transcripts"      element={<TeacherTranscript />} />
                    <Route path="/teacher/recitation"       element={<TeacherRecitation />} />
                    <Route path="/teacher/hifdh"            element={<TeacherHifdhReview />} />
                    <Route path="/teacher/hifdh-program"    element={<TeacherHifdhProgram />} />
                    <Route path="/teacher/hifdh-live"       element={<TeacherHifdhLive />} />
                    <Route path="/teacher/hifdh-plan"       element={<TeacherHifdhPlanBuilder />} />
                    <Route path="/teacher/hifdh-tracker"    element={<HifdhRevisionTracker />} />
                    <Route path="/teacher/majlis"           element={<TeacherMajlis />} />
                    <Route path="/teacher/support"          element={<TeacherSupport />} />
                    <Route path="/teacher/musabaqah"        element={<MusabaqahHub />} />
                    <Route path="/teacher/ramadan"          element={<RamadanPrograms />} />
                    <Route path="/teacher/settings"         element={<TeacherSettings />} />
                  </Route>

                  {/* ── Admin routes (inside DashboardLayout) ───────────── */}
                  <Route element={<ProtectedRoute requiredRole="admin"><DashboardLayout role="admin" /></ProtectedRoute>}>
                    <Route path="/admin"                             element={<AdminDashboard />} />
                    <Route path="/admin/quran"                        element={<AdminQuranPage />} />
                    <Route path="/admin/adhkaar"                      element={<AdminAdhkaarPage />} />
                    <Route path="/admin/subjects"                    element={<CourseManagement />} />
                    <Route path="/admin/subjects/:subjectId"         element={<CourseManagement />} />
                    <Route path="/admin/courses"                     element={<CourseManagement />} />
                    <Route path="/admin/learning"                    element={<Navigate to="/admin/courses" replace />} />
                    <Route path="/admin/syllabus"                    element={<SyllabusManager />} />
                    <Route path="/admin/level-subject-mapping"       element={<LevelSubjectMapping />} />
                    <Route path="/admin/timetable"                   element={<TimetableManagement />} />
                    <Route path="/admin/exam-timetable"              element={<ExamTimetableManagement />} />
                    <Route path="/admin/live-classes"                element={<LiveClassManagement />} />
                    <Route path="/admin/exams"                       element={<ExamManager />} />
                    <Route path="/admin/exams/:examId/live"          element={<ExamLiveMonitor />} />
                    <Route path="/admin/exams/create"                element={<ExamEditor />} />
                    <Route path="/admin/exams/:examId/edit"          element={<ExamEditor />} />
                    {/* Same component as /teacher/oral-exams — admin sees and
                        controls every teacher's oral exams from here too. */}
                    <Route path="/admin/oral-exams"                  element={<TeacherOralExams />} />
                    <Route path="/admin/grading"                     element={<GradingPage />} />
                    <Route path="/admin/question-bank"               element={<QuestionBank />} />
                    <Route path="/admin/proctoring"                  element={<ProctoringDashboard />} />
                    {/* Students hub — All Students / Attendance / Transcripts / Private
                        Sessions merged into one tabbed page (see StudentsHub.tsx) */}
                    <Route path="/admin/private-sessions"            element={<StudentsHub />} />
                    <Route path="/admin/students"                    element={<StudentsHub />} />
                    <Route path="/admin/students/:userId/view"       element={<ViewAsStudent />} />
                    <Route path="/admin/students/:userId/report-card" element={<ReportCard />} />
                    <Route path="/admin/view-as-student/:userId"     element={<ViewAsStudent />} />
                    <Route path="/admin/recordings"                  element={<RecordingManagement />} />
                    <Route path="/admin/live-class-management"       element={<LiveClassManagement />} />
                    <Route path="/admin/majlis-moderation"           element={<MajlisModeration />} />
                    <Route path="/admin/notifications"               element={<NotificationManagement />} />
                    <Route path="/admin/entrance-exam"               element={<EntranceExamAdmin />} />
                    <Route path="/admin/recitation-review"           element={<HifdhHub />} />
                    <Route path="/admin/hifdh-model-test"              element={<HifdhHub />} />
                    <Route path="/admin/hifdh-tracker"               element={<HifdhHub />} />
                    <Route path="/admin/hifdh-program"               element={<HifdhHub />} />
                    <Route path="/admin/hifdh"                       element={<Navigate to="/admin/hifdh-program" replace />} />
                    <Route path="/admin/hifdh-sessions"              element={<HifdhHub />} />
                    <Route path="/admin/recitation-test-settings"    element={<RegistrationHub />} />
                    <Route path="/admin/quran-recitations"           element={<QuranRecitationAdmin />} />
                    <Route path="/admin/letter-audio"                element={<LetterAudioRecorder />} />
                    {/* Registration hub — New Registrations / Pipeline Tracker /
                        Student Registration / Registration Settings / Subject
                        Registration merged into one tabbed page (see RegistrationHub.tsx) */}
                    <Route path="/admin/level-assignment"            element={<RegistrationHub />} />
                    <Route path="/admin/recitation-session"          element={<AdminRecitationSession />} />
                    <Route path="/admin/levels"                      element={<LevelManagement />} />
                    <Route path="/admin/transcripts"                 element={<StudentsHub />} />
                    <Route path="/admin/attendance"                  element={<StudentsHub />} />
                    <Route path="/admin/support-tickets"             element={<SupportTickets />} />
                    <Route path="/admin/contact-inbox"              element={<ContactInbox />} />
                    <Route path="/admin/analytics"                   element={<SiteAnalytics />} />
                    <Route path="/admin/payments"                    element={<PaymentManagement />} />
                    <Route path="/admin/teacher-payments"            element={<TeacherPayments />} />
                    <Route path="/admin/calendar"                    element={<AcademicCalendar />} />
                    <Route path="/admin/payment-settings"            element={<PaymentSettings />} />
                    <Route path="/admin/public-classes"              element={<PublicClassManagement />} />
                    <Route path="/admin/registration-settings"       element={<RegistrationHub />} />
                    <Route path="/admin/subject-registration"        element={<RegistrationHub />} />
                    <Route path="/admin/registration-diagnostics"   element={<RegistrationHub />} />
                    <Route path="/admin/student-registration"        element={<RegistrationHub />} />
                    <Route path="/admin/settings"                    element={<AdminSettings />} />
                    <Route path="/admin/app-releases"                element={<AppReleases />} />
                    <Route path="/admin/tasjeel"                     element={<RegistrationHub />} />
                    {/* Hub: choose between Quiz Arena or Recitation Competition */}
                    <Route path="/admin/musabaqah"                   element={<MusabaqahHub />} />
                    <Route path="/admin/ramadan"                     element={<RamadanPrograms />} />
                  </Route>

                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
            <ErrorBoundary fallbackRender={(err) => (
              <div style={{position:"fixed",inset:0,zIndex:2147483000,background:"#0b1f17",color:"#fff",padding:20,overflow:"auto",fontFamily:"monospace",fontSize:12}}>
                <p style={{fontSize:15,fontWeight:700,marginBottom:8}}>The live class crashed</p>
                <p style={{marginBottom:8,wordBreak:"break-word"}}>{err.name}: {err.message}</p>
                <pre style={{whiteSpace:"pre-wrap",opacity:.7,marginBottom:16}}>{(err.stack||"").split("\n").slice(0,6).join("\n")}</pre>
                <button onClick={()=>{try{localStorage.removeItem("tahleem_live_class");sessionStorage.removeItem("tahleem_live_class");}catch{} window.location.reload();}} style={{padding:"10px 18px",borderRadius:8,background:"#10b981",color:"#fff",border:0,fontWeight:700}}>Close and reload</button>
              </div>
            )}>
            <Suspense fallback={null}>
              <GlobalClassroomOverlay />
            </Suspense>
            </ErrorBoundary>
            </LiveClassProvider>
            </RecordingPlayerProvider>
          </BrowserRouter>
          </OfflineQueryCacheGate>
          </ForceUpdateGate>
        </TooltipProvider>
      </AuthProvider>
    </LanguageProvider>
  </QueryClientProvider>
);

// Restores route + scroll after Android WebView kills the backgrounded tab
function RoutePreloader() {
  const { user, roles } = useAuth();
  useEffect(() => {
    if (!user || roles.length === 0) return;
    const g = roles.includes("admin") ? ["admin", "teacher"] : roles.includes("teacher") ? ["teacher"] : ["student"];
    preloadGroups(g);
    // Warm Musabaqah screens before the user opens a competition. The loader
    // skips this on Save-Data / 2G connections, and imports are cached by the browser.
    const warmMusabaqah = () => preloadRoutes([
      "/musabaqah/general", "/musabaqah/quran", "/musabaqah/live",
      "/musabaqah/general/editor", "/student/musabaqah/general",
      "/student/musabaqah/waiting", "/student/musabaqah/result",
      "/student/musabaqah", "/musabaqah/general/leaderboard",
    ]);
    const warmCommon = () => preloadRoutes(["/student/majlis", "/student/courses"]);
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(warmMusabaqah, { timeout: 2200 });
      if (roles.includes("student") || (!roles.includes("admin") && !roles.includes("teacher"))) {
        window.requestIdleCallback(warmCommon, { timeout: 2600 });
      }
    } else {
      window.setTimeout(warmMusabaqah, 700);
      if (roles.includes("student") || (!roles.includes("admin") && !roles.includes("teacher"))) window.setTimeout(warmCommon, 1100);
    }
  }, [user?.id, roles.join(",")]);
  return null;
}

function AppStateRestorer() {
  useAppStateRestore();
  useNotificationNavigator(); // push taps navigate in-app instead of reloading

  // Give nativeApp.ts a way to navigate through the SPA router instead of
  // doing a hard window.location.assign() for deep links / notification taps.
  const navigate = useNavigate();
  const location = useLocation();
  const { inCall, hasConnected } = useLiveClass();
  const routeStackRef = useRef<Array<{ pathname: string; search: string; hash: string }>>([]);
  const lastRouteRef = useRef<{ pathname: string; search: string; hash: string } | null>(null);
  const ignoreNextRouteRef = useRef(false);

  useEffect(() => {
    setNavigateRef((path: string) => navigate(path));
    return () => setNavigateRef(null);
  }, [navigate]);

  // Remember the actual route the user came from. This also covers app
  // navigation opened from a tab/navbar when the native history index is 0.
  useEffect(() => {
    if (ignoreNextRouteRef.current) {
      ignoreNextRouteRef.current = false;
      lastRouteRef.current = { pathname: location.pathname, search: location.search, hash: location.hash };
      return;
    }
    const current = { pathname: location.pathname, search: location.search, hash: location.hash };
    const last = lastRouteRef.current;
    if (!last) {
      routeStackRef.current = [current];
    } else if (last.pathname !== current.pathname || last.search !== current.search || last.hash !== current.hash) {
      // Keep the full in-app route trail. A single "previous route" loses the
      // user's place after one Back press, especially in multi-step workflows.
      const stack = routeStackRef.current;
      const isBackToKnownRoute = stack.length > 1 && stack[stack.length - 2].pathname === current.pathname
        && stack[stack.length - 2].search === current.search && stack[stack.length - 2].hash === current.hash;
      if (isBackToKnownRoute) stack.pop();
      else {
        stack.push(current);
        if (stack.length > 100) stack.splice(0, stack.length - 100);
      }
    }
    lastRouteRef.current = current;
  }, [location.pathname, location.search, location.hash, location.key]);

  // Central Android system-back handling for normal app navigation.
  // The live-class overlay keeps ownership during a connected call.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    let handle: { remove: () => Promise<void> } | null = null;

    CapApp.addListener("backButton", () => {
      if (!active || (inCall && hasConnected)) return;

      // Prefer the real router history whenever it is available.
      const historyIndex = Number(window.history.state?.idx ?? 0);
      if (historyIndex > 0) {
        navigate(-1);
        return;
      }

      // If the native history index is unavailable/zero, return to the
      // previous in-app route rather than forcing the user to a role dashboard.
      const path = location.pathname;
      const stack = routeStackRef.current;
      const current = stack[stack.length - 1];
      const previous = stack.length > 1 ? stack[stack.length - 2] : null;
      if (previous && (!current || previous.pathname !== path || previous.search !== location.search || previous.hash !== location.hash)) {
        ignoreNextRouteRef.current = true;
        stack.pop();
        const destination = previous.pathname + previous.search + previous.hash;
        navigate(destination, { replace: true });
        return;
      }

      // Only use a role home when this is genuinely the first app screen.
      const home = path.startsWith("/admin") ? "/admin"
        : path.startsWith("/teacher") ? "/teacher"
        : path.startsWith("/student") ? "/student"
        : "/";
      if (path !== home) navigate(home, { replace: true });
    }).then(h => {
      if (active) handle = h;
      else h.remove();
    });

    return () => {
      active = false;
      handle?.remove();
    };
  }, [navigate, location.pathname, location.search, inCall, hasConnected]);

  return null;
}

// Logs a page_views row on every route change — public site + student +
// teacher + admin alike. See src/hooks/usePageViewTracking.ts.
function PageViewTracker() {
  usePageViewTracking();
  return null;
}

const App = () => (MAINTENANCE && !maintenanceBypassed() ? <Maintenance /> : <AppMain />);

export default App