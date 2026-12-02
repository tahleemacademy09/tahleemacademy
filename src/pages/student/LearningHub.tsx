/*  src/pages/student/LearningHub.tsx
    LEVEL LOGIC (updated):
    - COURSES are visible to ALL students regardless of level.
      Level filtering only applies at the subject level.
    - SUBJECTS support BOTH single `level` TEXT (legacy) and
      new `levels` TEXT[] (multi-level). A subject is visible when:
        • levels[] is empty / null  →  all students see it
        • levels[] contains student's level → visible
        • levels[] contains 'all'           → visible
        • Fallback: old `level` TEXT === student's level or 'all'/null
    - Admins/teachers bypass all filters and see everything.
*/
import { useState, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "@/hooks/use-toast";
import {
  BookOpen, Play, Lock, ArrowLeft, CheckCircle, Circle, Clock,
  Video, FileText, ClipboardList, Megaphone, Calendar,
  ChevronRight, LayoutGrid, List, GraduationCap, Layers,
  Settings, X, XCircle, RotateCcw, Pencil, Check,
} from "lucide-react";
import SubjectRecordings    from "@/components/classroom/SubjectRecordings";
import SubjectMaterials     from "@/components/classroom/SubjectMaterials";
import LessonClassResources from "@/components/classroom/LessonClassResources";
import SubjectSyllabus      from "@/components/classroom/SubjectSyllabus";
import SubjectAssignments   from "@/components/classroom/SubjectAssignments";
import SubjectAnnouncements from "@/components/classroom/SubjectAnnouncements";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { useLiveClass } from "@/contexts/LiveClassContext";
import { usePrivateStudent } from "@/hooks/usePrivateStudent";
import { useViewingTermId, useStaffTermId, useCurrentTermId } from "@/hooks/useCurrentTermId";
import TermSwitcher from "@/components/settings/TermSwitcher";

const G    = "#0f2d1f";
const GM   = "#1a4731";
const GOLD = "#c9a84c";

// ── Image that quietly falls back to a placeholder if the URL 404s/errors ──
// (e.g. a stale reference to a since-removed storage file) instead of
// showing the browser's broken-image icon.
const SafeImg = ({ src, alt, style, fallback }: { src: string; alt: string; style?: CSSProperties; fallback: ReactNode }) => {
  const [broken, setBroken] = useState(false);
  if (broken) return <>{fallback}</>;
  return <img src={src} alt={alt} style={style} onError={() => setBroken(true)} />;
};

const levelColor = (l: string) =>
  ({ beginner:     { bg:"#f0fff4", color:"#276749", border:"#9ae6b4" },
     intermediate: { bg:"#fffbeb", color:"#b7791f", border:"#f6d860" },
     advanced:     { bg:"#f5f0ff", color:"#6b46c1", border:"#d6bcfa" },
  }[l?.toLowerCase()] || { bg:"#f0fff4", color:"#276749", border:"#9ae6b4" });

const lvLabel = (l: string) =>
  ({ beginner:"Beginner", intermediate:"Intermediate", advanced:"Advanced" }[l] || l);

const subjectLevelMatch = (subject: any, studentLevel: string): boolean => {
  const lvs: string[] = subject?.levels ?? [];
  if (lvs.length > 0) {
    return lvs.includes(studentLevel) || lvs.includes("all");
  }
  const lv = subject?.level;
  if (!lv || lv === "all") return true;
  return lv === studentLevel;
};

const levelMatch = (itemLevel: string | null | undefined, studentLevel: string): boolean => {
  if (!itemLevel || itemLevel === "all") return true;
  return itemLevel === studentLevel;
};

// Very small markdown-ish renderer for lesson.content: plain paragraphs +
// "| a | b |" pipe tables (with a "|---|---|" separator row ignored).
// Deliberately minimal — this is teacher/curriculum reference text, not a
// full CMS field.
const renderLessonContent = (md: string, lang: "en" | "ar") => {
  const lines = (md || "").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith("|")) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i]);
        i++;
      }
      const rows = tableLines
        .filter((l) => !/^\|[\s-]*\|[\s-:|]*$/.test(l.trim()))
        .map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      if (rows.length) {
        const [head, ...body] = rows;
        blocks.push(
          <div key={key++} style={{ overflowX: "auto", margin: "10px 0" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12.5 }} dir={lang === "ar" ? "rtl" : "ltr"}>
              <thead>
                <tr>
                  {head.map((h, hi) => (
                    <th key={hi} style={{ textAlign: "left", padding: "6px 10px", borderBottom: "2px solid #e5e7eb", color: "#0f2d1f", fontWeight: 700, whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {body.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((c, ci) => (
                      <td key={ci} style={{ padding: "6px 10px", borderBottom: "1px solid #f0f4f0", color: "#374151" }}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }
    if (line.trim() === "") { i++; continue; }
    blocks.push(<p key={key++} style={{ fontSize: 13.5, lineHeight: 1.6, color: "#374151", margin: "0 0 10px" }}>{line}</p>);
    i++;
  }
  return blocks;
};

// scope="teacher" → same student-style UI, but limited to the courses/subjects
// the signed-in teacher actually teaches (owned or via the timetable).
interface Props { defaultTab?: "courses" | "live"; scope?: "teacher"; }

// ─────────────────────────────────────────────────────────────────────────────
const LearningHub = ({ defaultTab = "courses", scope }: Props) => {
  const { courseId }               = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, language }            = useLanguage();
  const { user, profile, hasRole } = useAuth();
  const viewingTermId = useViewingTermId(profile);
  const currentTermId = useCurrentTermId();
  const viewingPastTerm = !!(viewingTermId && currentTermId && viewingTermId !== currentTermId);
  const { data: viewingTerm } = useQuery({
    queryKey: ["learning-hub-viewing-term", viewingTermId],
    enabled: !!viewingTermId,
    queryFn: async () => {
      const { data, error } = await supabase.from("academic_terms").select("name, name_ar, is_current").eq("id", viewingTermId!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const navigate                   = useNavigate();
  const qc                         = useQueryClient();
  const isPrivileged               = hasRole("admin") || hasRole("teacher");
  const { joinClass }              = useLiveClass();
  const { isPrivateStudent, allowGeneralAccess } = usePrivateStudent();
  const isTeacherScope = scope === "teacher";
  const HUB_COURSE_KEY  = isTeacherScope ? "hub_teacher_selCourse"  : "hub_selCourse";
  const HUB_SUBJECT_KEY = isTeacherScope ? "hub_teacher_selSubject" : "hub_selSubject";
  const staffTermId = useStaffTermId();

  // ── Private student: load assigned subjects FIRST (used in filters below) ──
  const [privateSubjectIds, setPrivateSubjectIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!isPrivateStudent || !user?.id) { setPrivateSubjectIds(null); return; }
    supabase.from("private_student_subjects" as any)
      .select("subject_id").eq("student_id", user.id)
      .then(({ data }) => setPrivateSubjectIds(new Set((data || []).map((r: any) => r.subject_id))));
  }, [isPrivateStudent, user?.id]);

  // Filter helper: when private + not allowGeneralAccess, only show assigned subjects
  const isSubjectVisible = (subjectId: string): boolean => {
    if (!isPrivateStudent || allowGeneralAccess) return true;
    if (privateSubjectIds === null) return false;
    return privateSubjectIds.has(subjectId);
  };

  usePushNotifications();

  const [selCourse,       setSelCourseRaw]       = useState<any | null>(null);
  const [selectedSubject, setSelectedSubjectRaw] = useState<any | null>(null);
  const [subjectTab,      setSubjectTab]          = useState("syllabus");
  const [viewMode,        setViewMode]            = useState<"list" | "grid">("grid");
  const [activeLesson,    setActiveLesson]        = useState<string | null>(null);

  // Wrappers that also persist navigation state to sessionStorage so that
  // Android minimize + restore (or manual page refresh) keeps the student
  // on the same course/subject instead of bouncing back to the course list.
  const setSelCourse = (course: any | null) => {
    setSelCourseRaw(course);
    if (course) {
      sessionStorage.setItem(HUB_COURSE_KEY, course.id);
      sessionStorage.removeItem(HUB_SUBJECT_KEY);
    } else {
      sessionStorage.removeItem(HUB_COURSE_KEY);
      sessionStorage.removeItem(HUB_SUBJECT_KEY);
    }
  };
  const setSelectedSubject = (subject: any | null) => {
    setSelectedSubjectRaw(subject);
    if (subject) {
      sessionStorage.setItem(HUB_SUBJECT_KEY, subject.id);
    } else {
      sessionStorage.removeItem(HUB_SUBJECT_KEY);
    }
  };

  const studentLevel = (profile?.level || profile?.course_level || "") as string;

  // ── Queries ───────────────────────────────────────────────────────────────

  const { data: allCourses, isLoading: loadCourse } = useQuery({
    queryKey: ["all-courses-published"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("courses")
        .select("*")
        .eq("is_published", true)
        .order("sort_order");
      if (error) throw error;
      return data || [];
    },
  });

  // ── Private student: also load assigned course IDs ──────────────────────
  const [privateCourseIds, setPrivateCourseIds] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!isPrivateStudent || !user?.id) { setPrivateCourseIds(null); return; }
    supabase.from("private_student_courses" as any)
      .select("course_id").eq("student_id", user.id)
      .then(({ data, error }) => {
        if (error) { console.error("[LearningHub] Failed to load assigned courses:", error); setPrivateCourseIds(new Set()); return; }
        setPrivateCourseIds(new Set((data || []).map((r: any) => r.course_id)));
      });
  }, [isPrivateStudent, user?.id]);

  const isCourseVisible = (courseId: string): boolean => {
    if (!isPrivateStudent || allowGeneralAccess) return true;
    if (privateCourseIds === null) return false;
    return privateCourseIds.has(courseId);
  };

  // ── Level-based auto-enrollment (compulsory/optional subjects) ──────────
  // A subject only gets a row here once it's mapped to the student's level
  // via level_courses (see the trigger in the student_subject_enrollments
  // migration). Subjects with no row are unaffected — legacy/self-registered
  // subjects keep working exactly as before.
  const { data: subjectEnrollments } = useQuery({
    queryKey: ["subject-enrollments", user?.id],
    enabled: !!user?.id && !isPrivileged,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_subject_enrollments" as any)
        .select("subject_id, status, is_compulsory")
        .eq("student_id", user!.id);
      if (error) throw error;
      const map: Record<string, { status: "active" | "disenrolled"; is_compulsory: boolean }> = {};
      (data as any[] || []).forEach((r: any) => { map[r.subject_id] = { status: r.status, is_compulsory: r.is_compulsory }; });
      return map;
    },
  });

  // ── Subject registration settings modal — one place to enroll/disenroll
  // from optional subjects across ALL courses, instead of scattering the
  // action inside each course/subject view.
  const [showEnrollSettings, setShowEnrollSettings] = useState(false);
  const { data: allSubjectsAllCourses } = useQuery({
    queryKey: ["all-subjects-for-enrollment-settings"],
    enabled: !isPrivileged,
    queryFn: async () => {
      const { data, error } = await supabase.from("subjects").select("*").eq("is_active", true).order("title");
      if (error) throw error;
      return data || [];
    },
  });

  const getEnrollment = (subjectId: string) => subjectEnrollments?.[subjectId] ?? null;
  // No row → subject isn't level-mapped, so it's unaffected by this system.
  const isSubjectEnrolled = (subjectId: string): boolean => {
    const e = getEnrollment(subjectId);
    return !e || e.status === "active";
  };

  const [togglingSubjectId, setTogglingSubjectId] = useState<string | null>(null);
  const saveSubjectSelections = async (changes: { subjectId: string; active: boolean }[]) => {
    if (!user?.id || !changes.length) return;
    setTogglingSubjectId("saving");
    try {
      for (const change of changes) {
        const { error } = await supabase.rpc("set_subject_enrollment" as any, { p_subject_id: change.subjectId, p_active: change.active });
        if (error) throw error;
      }
      await qc.invalidateQueries({ queryKey: ["subject-enrollments", user.id] });
      toast({ title: language === "ar" ? "تم حفظ تسجيل المواد" : "Subject registration saved" });
      setShowEnrollSettings(false);
    } catch (e: any) {
      toast({ title: language === "ar" ? "فشل حفظ التسجيل" : "Could not save registration", description: e.message, variant: "destructive" });
    } finally { setTogglingSubjectId(null); }
  };
  const toggleSubjectEnrollment = async (subjectId: string, makeActive: boolean) => {
    setTogglingSubjectId(subjectId);
    try {
      const { error } = await supabase.rpc("set_subject_enrollment" as any, { p_subject_id: subjectId, p_active: makeActive });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["subject-enrollments", user?.id] });
      toast({
        title: makeActive
          ? (language === "ar" ? "✅ تم إعادة التسجيل" : "✅ Re-enrolled")
          : (language === "ar" ? "تم إلغاء التسجيل" : "Disenrolled"),
      });
    } catch (e: any) {
      toast({ title: language === "ar" ? "فشل الإجراء" : "Action failed", description: e.message, variant: "destructive" });
    } finally {
      setTogglingSubjectId(null);
    }
  };

  // ── Teacher scope: the subjects (and their courses) this teacher teaches ──
  // Owned subjects (subjects.teacher_id) plus co-teaching slots from
  // subject_timetable (teacher_id / teacher_ids[]) — same rule the old
  // My Subjects page used.
  const { data: teacherScopeData } = useQuery({
    queryKey: ["teacher-scope", user?.id, staffTermId],
    enabled: isTeacherScope && !!user?.id,
    queryFn: async () => {
      const ids = new Set<string>();
      const { data: owned, error: ownedError } = await supabase.from("subjects").select("id").eq("teacher_id", user!.id);
      if (ownedError) throw ownedError;
      (owned || []).forEach((r: any) => ids.add(r.id));
      let tt = supabase.from("subject_timetable" as any).select("subject_id, teacher_id, teacher_ids");
      if (staffTermId) tt = tt.eq("term_id", staffTermId);
      const { data: slots, error: slotsError } = await tt;
      if (slotsError) throw slotsError;
      (slots || []).forEach((r: any) => {
        if (r.subject_id && (r.teacher_id === user!.id || (Array.isArray(r.teacher_ids) && r.teacher_ids.includes(user!.id)))) ids.add(r.subject_id);
      });
      const courseIds = new Set<string>();
      if (ids.size > 0) {
        const { data: subs, error: subsError } = await supabase.from("subjects").select("id, course_id").in("id", [...ids]);
        if (subsError) throw subsError;
        (subs || []).forEach((r: any) => { if (r.course_id) courseIds.add(r.course_id); });
      }
      return { subjectIds: ids, courseIds };
    },
  });
  const inTeacherScope = (subjectId: string) => !isTeacherScope || !!teacherScopeData?.subjectIds.has(subjectId);

  const courses = isPrivileged
    ? (allCourses || []).filter((c: any) => !isTeacherScope || !!teacherScopeData?.courseIds.has(c.id))
    : (allCourses || []).filter((c: any) => levelMatch(c.level, studentLevel) && isCourseVisible(c.id));

  const { data: allCourseSubjects, isLoading: loadSubs } = useQuery({
    queryKey: ["course-subjects", selCourse?.id],
    enabled: !!selCourse,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subjects")
        .select("*")
        .eq("course_id", selCourse!.id)
        .eq("is_active", true)
        .order("title");
      if (error) throw error;
      return data || [];
    },
  });

  // Subjects tagged for a SPECIFIC set of terms (term_mode === "specific")
  // only show once the admin has tagged them for the term being viewed.
  // Subjects left on the default "all" mode always show, unaffected.
  const { data: visibleTermSubjectIds } = useQuery({
    queryKey: ["subject-terms-visible", viewingTermId],
    enabled: !!viewingTermId,
    queryFn: async () => {
      const { data, error } = await supabase.from("subject_terms" as any).select("subject_id").eq("term_id", viewingTermId);
      if (error) throw error;
      return new Set((data || []).map((r: any) => r.subject_id));
    },
  });
  const isSubjectInTerm = (s: any) => s.term_mode !== "specific" || visibleTermSubjectIds?.has(s.id);

  const courseSubjects = isPrivileged
    ? (allCourseSubjects || []).filter((s: any) => inTeacherScope(s.id))
    : (allCourseSubjects || []).filter((s: any) => subjectLevelMatch(s, studentLevel) && isSubjectVisible(s.id) && isSubjectEnrolled(s.id) && isSubjectInTerm(s));
  // Optional subjects the student disenrolled from — kept out of the main
  // grid (their lessons/materials/assignments are hidden) but still listed
  // separately with a Re-enroll action.
  const disenrolledCourseSubjects = isPrivileged ? [] : (allCourseSubjects || []).filter(
    (s: any) => subjectLevelMatch(s, studentLevel) && isSubjectVisible(s.id) && !isSubjectEnrolled(s.id) && isSubjectInTerm(s)
  );

  // Every subject visible to this student, across every course — grouped by
  // course_id for the registration Settings modal (compulsory subjects show
  // as locked, optional ones get an enroll/disenroll toggle).
  const enrollableSubjects = isPrivileged ? [] : (allSubjectsAllCourses || []).filter(
    (s: any) => subjectLevelMatch(s, studentLevel) && isSubjectVisible(s.id) && isSubjectInTerm(s)
  );
  const subjectsByCourse: Record<string, any[]> = {};
  enrollableSubjects.forEach((s: any) => {
    const cid = s.course_id || "uncategorized";
    if (!subjectsByCourse[cid]) subjectsByCourse[cid] = [];
    subjectsByCourse[cid].push(s);
  });

  const { data: subjectLessons, isLoading: loadLessons } = useQuery({
    queryKey: ["subject-lessons", selectedSubject?.id, viewingTermId],
    enabled: !!selectedSubject && !!viewingTermId,
    queryFn: async () => {
      // Only this term's lessons (plus legacy lessons with no term yet).
      const { data, error } = await supabase
        .from("lessons")
        .select("*")
        .or(`term_id.eq.${viewingTermId},term_id.is.null`)
        // FIX: lessons are keyed by subject_id (matches admin CourseManagement's
        // saveLesson, which writes subject_id). This previously queried
        // course_id === subject.id, which never matched anything lessons were
        // actually saved with, so no lesson ever appeared here.
        .eq("subject_id", selectedSubject!.id)
        .order("sort_order");
      if (error) throw error;
      return data || [];
    },
  });

  const { data: myProgress } = useQuery({
    queryKey: ["my-progress", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lesson_progress")
        .select("lesson_id,completed")
        .eq("user_id", user!.id)
        .eq("completed", true);
      if (error) throw error;
      return data || [];
    },
  });

  const { data: liveSessions } = useQuery({
    queryKey: ["live-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase.from("live_sessions").select("*").eq("status", "live");
      if (error) throw error;
      return data || [];
    },
    // Live status does not need a 5-second full-table poll; keep it responsive
    // while reducing repeated mobile data usage.
    staleTime: 10_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: true,
  });

  const { data: allSubjects } = useQuery({
    queryKey: ["all-subjects-flat"],
    queryFn: async () => {
      const { data, error } = await supabase.from("subjects").select("*").eq("is_active", true);
      if (error) throw error;
      return data || [];
    },
  });

  // ── Restore navigation state after refresh / Android minimize ────────────────
  useEffect(() => {
    const savedCourseId  = sessionStorage.getItem(HUB_COURSE_KEY);
    const savedSubjectId = sessionStorage.getItem(HUB_SUBJECT_KEY);
    if (!savedCourseId && !savedSubjectId) return;

    if (savedCourseId && allCourses?.length && !selCourse) {
      const found = (allCourses as any[]).find((c: any) => c.id === savedCourseId);
      if (found) setSelCourseRaw(found);
    }
    if (savedSubjectId && allSubjects?.length && !selectedSubject) {
      const found = (allSubjects as any[]).find((s: any) => s.id === savedSubjectId);
      if (found) setSelectedSubjectRaw(found);
    }
  }, [allCourses, allSubjects]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const subjectId = searchParams.get("subject");
    if (!subjectId || !allSubjects?.length || selectedSubject) return;
    const found = allSubjects.find((s: any) => s.id === subjectId);
    if (found) {
      setSelectedSubject(found);
      setSubjectTab("lessons");
    }
  }, [allSubjects, searchParams]);

  // Auto-join classroom when arriving from a class_ring push notification
  // (?autoJoin=true&subject=<id> deep-link set by schedule-class-reminders)
  useEffect(() => {
    const autoJoin  = searchParams.get("autoJoin") === "true" || searchParams.get("join") === "1";
    const subjectId = searchParams.get("subject");
    if (!autoJoin || !subjectId || !allSubjects?.length) return;
    const found = allSubjects.find((s: any) => s.id === subjectId);
    if (!found) return;
    // Open the classroom overlay immediately — same as tapping "Join" button
    joinClass(found, { autoJoin: true });
    // Remove the autoJoin param so a refresh doesn't re-trigger
    const next = new URLSearchParams(searchParams);
    next.delete("autoJoin");
    next.delete("join");
    setSearchParams(next, { replace: true });
  }, [allSubjects, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: urlCourse } = useQuery({
    queryKey: ["course", courseId],
    enabled: !!courseId,
    queryFn: async () => {
      const { data, error } = await supabase.from("courses").select("*").eq("id", courseId!).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: allUrlCourseSubjects } = useQuery({
    queryKey: ["url-course-subjects", courseId],
    enabled: !!courseId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subjects")
        .select("*")
        .eq("course_id", courseId!)
        .eq("is_active", true)
        .order("title");
      if (error) throw error;
      return data || [];
    },
  });

  const urlCourseSubjects = isPrivileged
    ? (allUrlCourseSubjects || []).filter((s: any) => inTeacherScope(s.id))
    : (allUrlCourseSubjects || []).filter((s: any) => subjectLevelMatch(s, studentLevel) && isSubjectVisible(s.id) && isSubjectEnrolled(s.id));
  const disenrolledUrlCourseSubjects = isPrivileged ? [] : (allUrlCourseSubjects || []).filter(
    (s: any) => subjectLevelMatch(s, studentLevel) && isSubjectVisible(s.id) && !isSubjectEnrolled(s.id)
  );

  // ── In-place lesson editing (admin/teacher only) ──────────────────────────
  // Lessons are rendered from lessons.interactive_html inside an iframe. The
  // pencil turns the text blocks inside that iframe editable; Save writes the
  // cleaned HTML back to the same column (RLS already allows admin + teacher).
  const lessonFrameRef = useRef<HTMLIFrameElement>(null);
  const [editingLesson, setEditingLesson] = useState(false);
  const [savingLesson,  setSavingLesson]  = useState(false);
  const [frameKey,      setFrameKey]      = useState(0);
  const EDITABLE_SELECTOR = "h2, p, li, .e";

  useEffect(() => { setEditingLesson(false); }, [activeLesson]);

  // Deep link from the admin Sessions list: ?subject=<id>&lesson=<id> opens that lesson in the
  // same viewer students see (admins/teachers get the pencil to edit it in place). Runs once.
  const deepLinkedLesson = useRef(false);
  useEffect(() => {
    const lid = searchParams.get("lesson");
    if (!lid || deepLinkedLesson.current || !selectedSubject || !subjectLessons?.length) return;
    if ((subjectLessons as any[]).some((l: any) => l.id === lid)) {
      deepLinkedLesson.current = true;
      setSubjectTab("lessons");
      setActiveLesson(lid);
    }
  }, [selectedSubject, subjectLessons, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const startLessonEdit = () => {
    const doc = lessonFrameRef.current?.contentDocument;
    if (!doc) return;
    doc.body.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR).forEach((el) => {
      el.setAttribute("contenteditable", "true");
      el.style.outline = "1px dashed #c9a84c";
      el.style.outlineOffset = "2px";
    });
    setEditingLesson(true);
  };

  const cancelLessonEdit = () => {
    setEditingLesson(false);
    setFrameKey((k) => k + 1); // reload the iframe from the saved HTML
  };

  const saveLessonEdit = async (lessonId: string) => {
    const doc = lessonFrameRef.current?.contentDocument;
    if (!doc) return;
    setSavingLesson(true);
    doc.body.querySelectorAll<HTMLElement>("[contenteditable]").forEach((el) => {
      el.removeAttribute("contenteditable");
      el.style.outline = "";
      el.style.outlineOffset = "";
      if (!el.getAttribute("style")) el.removeAttribute("style");
    });
    const html = "<!DOCTYPE html>" + doc.documentElement.outerHTML;
    const { error, count } = await supabase
      .from("lessons")
      .update({ interactive_html: html }, { count: "exact" })
      .eq("id", lessonId);
    setSavingLesson(false);
    if (error || !count) {
      toast({ title: t("Couldn't save changes", "تعذر حفظ التغييرات"), variant: "destructive" });
      startLessonEdit();
      return;
    }
    toast({ title: t("Lesson updated ✅", "تم تحديث الدرس ✅") });
    setEditingLesson(false);
    qc.invalidateQueries({ queryKey: ["subject-lessons"] });
  };

  const markComplete = useMutation({
    mutationFn: async (lessonId: string) => {
      const { error } = await supabase
        .from("lesson_progress")
        .upsert(
          { user_id: user!.id, lesson_id: lessonId, completed: true, completed_at: new Date().toISOString() },
          { onConflict: "user_id,lesson_id" }
        );
      if (error) throw error;
    },
    onSuccess: (_, lessonId) => {
      qc.invalidateQueries({ queryKey: ["my-progress"] });
      qc.invalidateQueries({ queryKey: ["subject-lessons", selectedSubject?.id] });
      toast({ title: t("Lesson completed! ✅", "تم إكمال الدرس! ✅") });
      if (subjectLessons) {
        const idx = subjectLessons.findIndex((l: any) => l.id === lessonId);
        if (idx < subjectLessons.length - 1) setActiveLesson(subjectLessons[idx + 1].id);
      }
    },
  });

  const completedSet = new Set((myProgress || []).map((p: any) => p.lesson_id));
  const isLive = (sid: string) => liveSessions?.some((s: any) => s.subject_id === sid);

  // Rendered from every return branch below so "manage in Subject
  // Registration" works no matter which view the student is on.
  const enrollmentSettingsModal = !isPrivileged ? (
    <EnrollmentSettingsModal
      open={showEnrollSettings}
      onClose={() => setShowEnrollSettings(false)}
      courses={courses}
      subjectsByCourse={subjectsByCourse}
      getEnrollment={getEnrollment}
      onToggleEnrollment={toggleSubjectEnrollment}
      togglingSubjectId={togglingSubjectId}
      language={language}
      t={t}
    />
  ) : null;

  // Lessons render as a collapsible accordion now — nothing auto-expands on
  // load. activeLesson only gets set when the student taps a lesson row, or
  // when a Syllabus item is clicked (openLessonFromSyllabus below).

  // ═══════════════════════════════════════════════════════════════════════════
  // URL-BASED COURSE VIEW (/student/courses/:courseId)
  // ═══════════════════════════════════════════════════════════════════════════
  if (courseId && urlCourse) {
    if (!selectedSubject) {
      return (
        <div style={{ fontFamily:"'Cairo',sans-serif", background:"#f8fafb", minHeight:"100vh" }}>
          <style>{`@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap');@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          <div style={{ background:`linear-gradient(135deg,${G},${GM})`, padding:"14px 16px 20px" }}>
            <button onClick={() => navigate("/student/courses")} style={{ display:"flex", alignItems:"center", gap:6, color:"rgba(255,255,255,.8)", background:"rgba(255,255,255,.12)", border:"none", borderRadius:20, padding:"6px 14px", cursor:"pointer", fontSize:12, marginBottom:14, fontFamily:"'Cairo',sans-serif" }}>
              <ArrowLeft style={{ width:13, height:13 }} />{t("Back", "رجوع")}
            </button>
            <h1 style={{ fontSize:20, fontWeight:900, color:"#fff", margin:"0 0 4px" }}>{language === "ar" ? urlCourse.title_ar || urlCourse.title : urlCourse.title}</h1>
            {urlCourse.title_ar && language !== "ar" && <p style={{ fontSize:14, color:GOLD, margin:"0 0 8px", fontFamily:"serif" }} dir="rtl">{urlCourse.title_ar}</p>}
            {urlCourse.level && <span style={{ fontSize:11, padding:"3px 10px", borderRadius:20, fontWeight:700, ...levelColor(urlCourse.level) }}>{lvLabel(urlCourse.level)}</span>}
          </div>
          <div style={{ padding:16, maxWidth:720, margin:"0 auto" }}>
            {urlCourseSubjects.length === 0 ? (
              <div style={{ background:"#fff", borderRadius:16, padding:"40px 20px", textAlign:"center", border:"1px solid #e5e7eb" }}>
                <BookOpen style={{ width:36, height:36, color:"#d1d5db", margin:"0 auto 12px" }} />
                <p style={{ color:"#9ca3af", fontSize:14 }}>{t("No subjects yet", "لا توجد مواد بعد")}</p>
              </div>
            ) : (
              <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))", gap:14 }}>
                {urlCourseSubjects.map((sub: any) => (
                  <SubjectCard
                    key={sub.id} subject={sub} onClick={() => setSelectedSubject(sub)} live={isLive(sub.id)} language={language}
                    enrollment={getEnrollment(sub.id)}
                  />
                ))}
              </div>
            )}
          </div>
          {enrollmentSettingsModal}
        </div>
      );
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SUBJECT DETAIL — with tabs
  // ═══════════════════════════════════════════════════════════════════════════
  if (selectedSubject) {
    const subjEnrollment = getEnrollment(selectedSubject.id);
    if (!isPrivileged && subjEnrollment?.status === "disenrolled") {
      return (
        <div style={{ fontFamily:"'Cairo',sans-serif", background:"#f8fafb", minHeight:"100vh", display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
          <div style={{ textAlign:"center", maxWidth:340 }}>
            <Lock style={{ width:40, height:40, color:"#f59e0b", margin:"0 auto 14px" }} />
            <p style={{ fontWeight:800, color:G, marginBottom:6 }}>
              {t("You've disenrolled from this subject", "لقد ألغيت تسجيلك في هذه المادة")}
            </p>
            <p style={{ fontSize:13, color:"#9ca3af", marginBottom:16, lineHeight:1.6 }}>
              {t("Its lessons, materials, assignments and exams are hidden until you re-enroll.",
                 "دروسها ومصادرها وواجباتها واختباراتها مخفية حتى تعيد التسجيل.")}
            </p>
            <button
              onClick={() => setShowEnrollSettings(true)}
              style={{ padding:"10px 20px", borderRadius:10, background:G, border:"none", color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer", display:"inline-flex", alignItems:"center", gap:6 }}
            >
              <Settings style={{ width:14, height:14 }} />
              {t("Manage in Subject Registration", "إدارتها من تسجيل المواد")}
            </button>
            <button
              onClick={() => setSelectedSubject(null)}
              style={{ display:"block", margin:"12px auto 0", background:"none", border:"none", color:"#9ca3af", fontSize:12, cursor:"pointer" }}
            >
              {t("Back", "رجوع")}
            </button>
          </div>
          {enrollmentSettingsModal}
        </div>
      );
    }
    const live  = isLive(selectedSubject.id);
    const done  = new Set((myProgress || []).filter((p: any) => p.completed).map((p: any) => p.lesson_id));
    const totalL = (subjectLessons || []).length;
    const doneL  = (subjectLessons || []).filter((l: any) => done.has(l.id)).length;
    const pct    = totalL > 0 ? Math.round((doneL / totalL) * 100) : 0;

    const TABS = [
      { id:"syllabus",      icon:Calendar,      label:t("Syllabus","المنهج"),       count:null },
      { id:"lessons",       icon:BookOpen,      label:t("Lessons","الدروس"),        count:totalL },
      { id:"assignments",   icon:ClipboardList, label:t("Tasks","الواجبات"),        count:null },
      { id:"materials",     icon:FileText,      label:t("Materials","المواد"),      count:null },
      { id:"recordings",    icon:Video,         label:t("Recordings","التسجيلات"),  count:null },
      { id:"announcements", icon:Megaphone,     label:t("News","الإعلانات"),        count:null },
    ];

    const activeL = subjectLessons?.find((l: any) => l.id === activeLesson);

    // Jump here from a Syllabus item: switch to the Lessons tab and expand
    // that specific lesson in the accordion.
    const openLessonFromSyllabus = (lessonId: string) => {
      setSubjectTab("lessons");
      setActiveLesson(lessonId);
    };

    return (
      <div style={{ fontFamily:"'Cairo',sans-serif", background:"#f8fafb", minHeight:"100vh" }}>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap');@keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}`}</style>

        {/* ── Full-screen lesson viewer — opens over everything, own scroll, own back button ── */}
        {activeLesson && activeL && (
          <div style={{ position:"fixed", inset:0, zIndex:1000, background:"#fff", display:"flex", flexDirection:"column" }}>
            <div style={{ background:`linear-gradient(135deg,${G},${GM})`, padding:"14px 16px", display:"flex", alignItems:"center", gap:12, flexShrink:0 }}>
              <button
                onClick={() => setActiveLesson(null)}
                style={{ display:"flex", alignItems:"center", gap:6, color:"#fff", background:"rgba(255,255,255,.14)", border:"none", borderRadius:20, padding:"7px 14px", cursor:"pointer", fontSize:12, fontFamily:"'Cairo',sans-serif", flexShrink:0 }}>
                <ArrowLeft style={{ width:13, height:13 }} />{t("Back","رجوع")}
              </button>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:14, fontWeight:800, color:"#fff", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                  {language === "ar" ? activeL.title_ar || activeL.title : activeL.title}
                </div>
                {activeL.duration_minutes > 0 && (
                  <div style={{ fontSize:11, color:"rgba(255,255,255,.65)", marginTop:1 }}>
                    <Clock style={{ width:10, height:10, display:"inline", marginRight:3 }} />{activeL.duration_minutes} {t("min","د")}
                  </div>
                )}
              </div>
              {done.has(activeL.id) && !editingLesson && (
                <span style={{ display:"flex", alignItems:"center", gap:4, fontSize:11, fontWeight:700, color:"#86efac", flexShrink:0 }}>
                  <CheckCircle style={{ width:14, height:14 }} />{t("Done","مكتمل")}
                </span>
              )}
              {/* Edit controls — admin/teacher only, and only for static lesson pages (no <script>) */}
              {isPrivileged && activeL.interactive_html && !/<script/i.test(activeL.interactive_html) && (
                editingLesson ? (
                  <div style={{ display:"flex", gap:6, flexShrink:0 }}>
                    <button onClick={() => saveLessonEdit(activeL.id)} disabled={savingLesson} aria-label={t("Save","حفظ")}
                      style={{ display:"flex", alignItems:"center", gap:5, color:G, background:GOLD, border:"none", borderRadius:20, padding:"7px 12px", cursor:"pointer", fontSize:12, fontWeight:700 }}>
                      <Check style={{ width:13, height:13 }} />{savingLesson ? "…" : t("Save","حفظ")}
                    </button>
                    <button onClick={cancelLessonEdit} disabled={savingLesson} aria-label={t("Cancel","إلغاء")}
                      style={{ display:"flex", alignItems:"center", color:"#fff", background:"rgba(255,255,255,.14)", border:"none", borderRadius:20, padding:"7px 10px", cursor:"pointer" }}>
                      <X style={{ width:14, height:14 }} />
                    </button>
                  </div>
                ) : (
                  <button onClick={startLessonEdit} aria-label={t("Edit lesson","تعديل الدرس")}
                    style={{ display:"flex", alignItems:"center", color:"#fff", background:"rgba(255,255,255,.14)", border:"none", borderRadius:20, padding:"8px 10px", cursor:"pointer", flexShrink:0 }}>
                    <Pencil style={{ width:14, height:14 }} />
                  </button>
                )
              )}
            </div>

            <div style={{ flex:1, overflowY:"auto", background:"#fbfdfc" }}>
              {activeL.interactive_html ? (
                <iframe
                  key={`${activeL.id}-${frameKey}`}
                  ref={lessonFrameRef}
                  srcDoc={activeL.interactive_html}
                  // allow-same-origin is required for the mic (speech recognition) to
                  // get a real, non-opaque origin — without it, getUserMedia is denied
                  // outright in a srcDoc iframe. allow="microphone" is the permissions-
                  // policy grant that actually lets the mic prompt appear at all.
                  sandbox="allow-scripts allow-same-origin"
                  allow="microphone; autoplay"
                  style={{ width:"100%", height:"100%", minHeight:"100%", border:"none", display:"block" }}
                  title={activeL.title}
                />
              ) : activeL.video_url ? (
                <div style={{ aspectRatio:"16/9", background:"#000" }}>
                  <iframe src={activeL.video_url} style={{ width:"100%", height:"100%", border:"none" }} allowFullScreen />
                </div>
              ) : activeL.content ? (
                <div style={{ padding:"18px 20px", maxWidth:720, margin:"0 auto" }}>{renderLessonContent(activeL.content, language === "ar" ? "ar" : "en")}</div>
              ) : (
                <div style={{ height:"100%", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:8 }}>
                  <Play style={{ width:44, height:44, color:"#d1d5db" }} />
                  <p style={{ fontSize:13, color:"#9ca3af" }}>{t("No video for this lesson","لا يوجد فيديو")}</p>
                </div>
              )}
            </div>

            {/* Recording + materials of the live class that taught this lesson (hidden when none) */}
            <LessonClassResources lessonId={activeL.id} />

            <div style={{ padding:"14px 20px", borderTop:"1px solid #f0f4f0", background:"#fff", flexShrink:0 }}>
              {!done.has(activeL.id) ? (
                <button onClick={() => markComplete.mutate(activeL.id)} disabled={markComplete.isPending}
                  style={{ width:"100%", display:"flex", alignItems:"center", justifyContent:"center", gap:8, padding:"12px 22px", borderRadius:12, background:G, border:"none", color:"#fff", fontSize:13, fontWeight:700, cursor:"pointer" }}>
                  <CheckCircle style={{ width:15, height:15 }} />
                  {markComplete.isPending ? "Saving…" : t("Mark as Complete","تحديد كمكتمل")}
                </button>
              ) : (
                <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:6, padding:"10px 16px", borderRadius:20, background:"#f0fff4", color:"#22c55e", fontSize:13, fontWeight:700, border:"1px solid #86efac" }}>
                  <CheckCircle style={{ width:14, height:14 }} />{t("Completed","مكتمل")}
                </div>
              )}
            </div>
          </div>
        )}

        <div style={{ background:`linear-gradient(135deg,${G},${GM})`, padding:"14px 16px 0" }}>
          <button
            onClick={() => { setSelectedSubject(null); setActiveLesson(null); }}
            style={{ display:"flex", alignItems:"center", gap:6, color:"rgba(255,255,255,.8)", background:"rgba(255,255,255,.12)", border:"none", borderRadius:20, padding:"6px 14px", cursor:"pointer", fontSize:12, marginBottom:14, fontFamily:"'Cairo',sans-serif" }}>
            <ArrowLeft style={{ width:13, height:13 }} />{t("Back", "رجوع")}
          </button>

          <div style={{ textAlign:"center", padding:"0 8px 16px" }}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"center", gap:10, flexWrap:"wrap", marginBottom:8 }}>
              <h1 style={{ fontSize:20, fontWeight:900, color:"#fff", margin:0 }}>
                {language === "ar" ? selectedSubject.title_ar || selectedSubject.title : selectedSubject.title}
              </h1>
              {live && <span style={{ fontSize:10, fontWeight:800, padding:"3px 9px", borderRadius:20, background:"#ef4444", color:"#fff", animation:"pulse 1.5s infinite" }}>● LIVE</span>}
            </div>
            {selectedSubject.title_ar && (
              <p dir="rtl" style={{ fontSize:14, color:GOLD, margin:"0 0 4px", fontFamily:"'Amiri','Cairo',serif" }}>
                {selectedSubject.title_ar}
              </p>
            )}
            {selectedSubject.description && (
              <p dir="rtl" style={{ fontSize:13, color:"rgba(255,255,255,.75)", margin:"0 0 6px", lineHeight:1.7, fontFamily:"'Amiri','Cairo',serif" }}>
                {selectedSubject.description}
              </p>
            )}
            {selectedSubject.title_ar && selectedSubject.title_ar !== selectedSubject.title && language !== "ar" && (
              <p style={{ fontSize:12, color:"rgba(255,255,255,.55)", margin:0, lineHeight:1.6 }}>
                {selectedSubject.title}
              </p>
            )}

            {totalL > 0 && (
              <div style={{ marginTop:12, display:"flex", alignItems:"center", gap:8, justifyContent:"center" }}>
                <div style={{ width:140, height:5, borderRadius:3, background:"rgba(255,255,255,.2)", overflow:"hidden" }}>
                  <div style={{ width:`${pct}%`, height:"100%", borderRadius:3, background:GOLD }} />
                </div>
                <span style={{ fontSize:11, color:"rgba(255,255,255,.7)" }}>{doneL}/{totalL}</span>
              </div>
            )}

            {/* Join/Start class — uses global LiveClassContext, persists across navigation */}
            <button
              onClick={() => joinClass(selectedSubject)}
              style={{ marginTop:14, display:"inline-flex", alignItems:"center", gap:6, padding:"10px 20px", borderRadius:12, background:GOLD, border:"none", color:G, fontSize:13, fontWeight:900, cursor:"pointer", fontFamily:"'Cairo',sans-serif", boxShadow:"0 4px 12px rgba(201,168,76,.4)" }}>
              <Video style={{ width:14, height:14 }} />
              {live ? t("Join","انضمام") : isPrivileged ? t("Start","بدء") : t("Class","الفصل")}
            </button>
          </div>

          <div style={{ display:"flex", overflowX:"auto", scrollbarWidth:"none" }}>
            {TABS.map(tab => (
              <button key={tab.id} onClick={() => setSubjectTab(tab.id)}
                style={{ display:"flex", alignItems:"center", gap:5, padding:"10px 14px", border:"none", background:"none", cursor:"pointer", fontFamily:"'Cairo',sans-serif", fontSize:12, fontWeight: subjectTab===tab.id ? 700 : 400, color: subjectTab===tab.id ? "#fff" : "rgba(255,255,255,.5)", borderBottom: subjectTab===tab.id ? "2.5px solid #fff" : "2.5px solid transparent", whiteSpace:"nowrap", flexShrink:0 }}>
                <tab.icon style={{ width:12, height:12 }} />{tab.label}
                {tab.count !== null && tab.count > 0 && <span style={{ fontSize:9, background:"rgba(255,255,255,.22)", borderRadius:10, padding:"1px 5px", marginLeft:2 }}>{tab.count}</span>}
              </button>
            ))}
          </div>
        </div>

        <div style={{ padding:"16px", maxWidth:720, margin:"0 auto" }}>
          {subjectTab === "lessons" && (
            <>
              {loadLessons ? (
                <div style={{ textAlign:"center", padding:40, color:"#9ca3af" }}>Loading…</div>
              ) : !(subjectLessons||[]).length ? (
                <div style={{ background:"#fff", borderRadius:16, padding:"40px 20px", textAlign:"center", border:"1px solid #e5e7eb" }}>
                  <BookOpen style={{ width:36, height:36, color:"#d1d5db", margin:"0 auto 12px" }} />
                  <p style={{ color:"#9ca3af", fontSize:14 }}>{t("No lessons yet", "لا توجد دروس بعد")}</p>
                </div>
              ) : (
                <div style={{ background:"#fff", borderRadius:16, border:"1px solid #e5e7eb", overflow:"hidden" }}>
                  <div style={{ padding:"14px 18px", borderBottom:"1px solid #f0f4f0", fontSize:13, fontWeight:700, color:G }}>
                    {t("Lessons", "الدروس")} ({(subjectLessons||[]).length})
                  </div>
                  {(subjectLessons||[]).map((lesson: any, idx: number) => {
                    const isComp = done.has(lesson.id);
                    return (
                      <button key={lesson.id} onClick={() => setActiveLesson(lesson.id)}
                        style={{ width:"100%", display:"flex", alignItems:"center", gap:12, padding:"12px 18px", background:"#fff", border:"none", borderBottom:"1px solid #f0f4f0", cursor:"pointer", textAlign:"left", transition:"background .15s" }}>
                        {isComp
                          ? <CheckCircle style={{ width:19, height:19, color:"#22c55e", flexShrink:0 }} />
                          : <Circle     style={{ width:19, height:19, color:"#d1d5db", flexShrink:0 }} />}
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontSize:13, fontWeight:500, color: isComp ? "#9ca3af" : G, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                            {idx+1}. {language === "ar" ? lesson.title_ar || lesson.title : lesson.title}
                          </div>
                          {lesson.duration_minutes > 0 && <div style={{ fontSize:11, color:"#9ca3af", marginTop:2 }}><Clock style={{ width:10, height:10, display:"inline", marginRight:3 }} />{lesson.duration_minutes} {t("min","د")}</div>}
                        </div>
                        <ChevronRight style={{ width:14, height:14, color:"#d1d5db", flexShrink:0 }} />
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {subjectTab === "syllabus"      && <SubjectSyllabus      subjectId={selectedSubject.id} onOpenLesson={openLessonFromSyllabus} />}
          {subjectTab === "recordings"    && <SubjectRecordings    subjectId={selectedSubject.id} />}
          {subjectTab === "materials"     && <SubjectMaterials     subjectId={selectedSubject.id} />}
          {subjectTab === "assignments"   && <SubjectAssignments   subjectId={selectedSubject.id} />}
          {subjectTab === "announcements" && <SubjectAnnouncements subjectId={selectedSubject.id} />}
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // COURSE SUBJECTS VIEW (after clicking a course card)
  // ═══════════════════════════════════════════════════════════════════════════
  if (selCourse) {
    const lc = levelColor(selCourse.level);
    return (
      <div style={{ fontFamily:"'Cairo',sans-serif", background:"#f8fafb", minHeight:"100vh" }}>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap');@keyframes spin{to{transform:rotate(360deg)}};@keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}`}</style>
        <div style={{ background: selCourse.image_url ? `linear-gradient(rgba(0,0,0,.5),rgba(0,0,0,.65)),url("${selCourse.image_url}") center/cover, linear-gradient(135deg,${G},${GM})` : `linear-gradient(135deg,${G},${GM})`, padding:"14px 16px 20px" }}>
          <button onClick={() => setSelCourse(null)} style={{ display:"flex", alignItems:"center", gap:6, color:"rgba(255,255,255,.8)", background:"rgba(255,255,255,.12)", border:"none", borderRadius:20, padding:"6px 14px", cursor:"pointer", fontSize:12, marginBottom:14, fontFamily:"'Cairo',sans-serif" }}>
            <ArrowLeft style={{ width:13, height:13 }} />{t("Back","رجوع")}
          </button>
          <h1 style={{ fontSize:20, fontWeight:900, color:"#fff", margin:"0 0 4px" }}>
            {language === "ar" ? selCourse.title_ar || selCourse.title : selCourse.title}
          </h1>
          {selCourse.title_ar && language !== "ar" && <p style={{ fontSize:13, color:GOLD, margin:"0 0 8px", fontFamily:"serif" }} dir="rtl">{selCourse.title_ar}</p>}
          {selCourse.level && selCourse.level !== "all" && (
            <span style={{ fontSize:11, padding:"3px 10px", borderRadius:20, fontWeight:700, ...lc }}>{lvLabel(selCourse.level)}</span>
          )}
          {selCourse.description && <p style={{ fontSize:12, color:"rgba(255,255,255,.65)", marginTop:8 }}>{selCourse.description}</p>}
        </div>
        <div style={{ padding:16, maxWidth:720, margin:"0 auto" }}>
          {loadSubs ? (
            <div style={{ textAlign:"center", padding:40, color:"#9ca3af" }}>Loading subjects…</div>
          ) : courseSubjects.length === 0 ? (
            <div style={{ background:"#fff", borderRadius:16, padding:"40px 20px", textAlign:"center", border:"1px solid #e5e7eb" }}>
              <BookOpen style={{ width:36, height:36, color:"#d1d5db", margin:"0 auto 12px" }} />
              <p style={{ color:"#9ca3af", fontSize:14 }}>
                {isPrivileged
                  ? t("No subjects yet", "لا توجد مواد بعد")
                  : t("No subjects available for your level yet", "لا توجد مواد لمستواك بعد")}
              </p>
            </div>
          ) : (
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))", gap:14 }}>
              {courseSubjects.map((sub: any) => (
                <SubjectCard
                  key={sub.id}
                  subject={sub}
                  onClick={() => { setSelectedSubject(sub); setSubjectTab("lessons"); }}
                  live={isLive(sub.id)}
                  language={language}
                  enrollment={getEnrollment(sub.id)}
                />
              ))}
            </div>
          )}
        </div>
        {enrollmentSettingsModal}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MAIN HUB — COURSE CARDS
  // ═══════════════════════════════════════════════════════════════════════════
  const anyLive = (liveSessions || []).length > 0;

  // Per-course LIVE check: only show LIVE badge when a subject in THAT specific
  // course has an active live session — not when any session is running globally.
  const isCourseLive = (courseId: string): boolean => {
    const liveSubjectIds = new Set((liveSessions || []).map((ls: any) => ls.subject_id));
    return (allSubjects || []).some(
      (s: any) => s.course_id === courseId && liveSubjectIds.has(s.id)
    );
  };

  // ── PRIVATE STUDENT: load assigned subject IDs ─────────────────────────
  return (
    <div style={{ fontFamily:"'Cairo',sans-serif", background:"#f8fafb", minHeight:"100vh" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap');
        @keyframes pulse   { 0%,100%{opacity:1}50%{opacity:.4} }
        @keyframes fadeUp  { from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)} }
        @keyframes shimmer { 0%{background-position:-200% 0}100%{background-position:200% 0} }
        .sc:hover { box-shadow: 0 8px 28px rgba(15,45,31,.13) !important; transform: translateY(-2px) !important; }
        .sc       { transition: box-shadow .2s, transform .2s; }
      `}</style>

      {viewingPastTerm && (
        <div role="status" style={{ margin:"12px 14px 0", padding:"11px 13px", borderRadius:12, background:"#fff7ed", border:"1px solid #fed7aa", color:"#9a3412", display:"flex", alignItems:"center", gap:10 }}>
          <Calendar style={{ width:17, height:17, flexShrink:0 }} />
          <div style={{ flex:1, fontSize:12, lineHeight:1.45 }}>
            <strong>{t("You are viewing a previous term", "أنت تشاهد فصلاً دراسياً سابقاً")}</strong>
            <div>{t("Current term:", "الفصل الحالي:")} {language === "ar" ? viewingTerm?.name_ar || viewingTerm?.name : viewingTerm?.name}. {t("Go to Settings to switch back to the current term.", "انتقل إلى الإعدادات للعودة إلى الفصل الحالي.")}</div>
          </div>
          <button onClick={() => navigate("/student/profile")} style={{ border:0, borderRadius:9, padding:"8px 10px", background:"#9a3412", color:"#fff", fontWeight:800, fontSize:11, whiteSpace:"nowrap" }}>{t("Settings", "الإعدادات")}</button>
        </div>
      )}
      <div style={{ background:`linear-gradient(135deg,${G} 0%,${GM} 100%)`, padding:"20px 18px 22px" }}>
        <div style={{ display:"flex", alignItems:"flex-start", justifyContent:"space-between" }}>
          <div>
            <div style={{ display:"flex", alignItems:"center", gap:9, marginBottom:5 }}>
              <GraduationCap style={{ width:22, height:22, color:GOLD }} />
              <h1 style={{ fontSize:22, fontWeight:900, color:"#fff", margin:0 }}>{isTeacherScope ? t("My Courses","دوراتي") : t("Learning Hub","مركز التعلم")}</h1>
            </div>
            <p style={{ fontSize:12, color:"rgba(255,255,255,.5)", margin:"0 0 14px" }}>
              {isTeacherScope ? t("Courses you teach","الدورات التي تدرّسها") : t("Courses & subjects","الدورات والمواد")}
            </p>
            <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
              {!isPrivileged && (
                <>
                  <span style={{ fontSize:11, color:"rgba(255,255,255,.5)" }}>{t("Your Level:","مستواك:")}</span>
                  <span style={{ fontSize:11, padding:"3px 12px", borderRadius:20, fontWeight:700, ...levelColor(studentLevel) }}>
                    {lvLabel(studentLevel)}
                  </span>
                </>
              )}
              {isPrivileged && !isTeacherScope && (
                <span style={{ fontSize:11, padding:"3px 12px", borderRadius:20, fontWeight:700, background:"rgba(255,255,255,.15)", color:"#fff" }}>
                  {t("All Levels (Admin/Teacher)","جميع المستويات")}
                </span>
              )}
              {anyLive && (
                <span style={{ marginLeft:4, fontSize:11, padding:"3px 11px", borderRadius:20, background:"#ef4444", color:"#fff", fontWeight:700, display:"flex", alignItems:"center", gap:5, animation:"pulse 1.5s infinite" }}>
                  <span style={{ width:6, height:6, borderRadius:"50%", background:"#fff", display:"inline-block" }} />{t("Live","مباشر")}
                </span>
              )}
            </div>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
            {!isPrivileged && (
              <button onClick={() => setShowEnrollSettings(true)} title={t("Subject Registration","تسجيل المواد")} style={{ width:36, height:36, borderRadius:11, border:"none", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", background:"rgba(255,255,255,.12)", color:"rgba(255,255,255,.85)", transition:"all .15s" }}>
                <Settings style={{ width:17, height:17 }} />
              </button>
            )}
            <div style={{ display:"flex", background:"rgba(255,255,255,.12)", borderRadius:11, padding:3, gap:2 }}>
              <button onClick={() => setViewMode("grid")} style={{ width:36, height:36, borderRadius:8, border:"none", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", background: viewMode==="grid" ? "#fff" : "transparent", color: viewMode==="grid" ? G : "rgba(255,255,255,.6)", transition:"all .15s" }}>
                <LayoutGrid style={{ width:17, height:17 }} />
              </button>
              <button onClick={() => setViewMode("list")} style={{ width:36, height:36, borderRadius:8, border:"none", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", background: viewMode==="list" ? "#fff" : "transparent", color: viewMode==="list" ? G : "rgba(255,255,255,.6)", transition:"all .15s" }}>
                <List style={{ width:17, height:17 }} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {enrollmentSettingsModal}

      <div style={{ padding:"16px", maxWidth:800, margin:"0 auto" }}>
        {loadCourse && (
          <div style={{ display:"grid", gridTemplateColumns: viewMode==="grid" ? "repeat(auto-fill,minmax(180px,1fr))" : "1fr", gap:12 }}>
            {[1,2,3].map(i => <div key={i} style={{ height: viewMode==="grid" ? 220 : 120, borderRadius:16, background:"linear-gradient(90deg,#e5e7eb 25%,#f0f4f0 50%,#e5e7eb 75%)", backgroundSize:"200% 100%", animation:"shimmer 1.4s infinite" }} />)}
          </div>
        )}

        {!loadCourse && courses.length > 0 && (
          <div style={{ display:"grid", gridTemplateColumns: viewMode==="grid" ? "repeat(auto-fill,minmax(180px,1fr))" : "1fr", gap:14, animation:"fadeUp .3s ease" }}>
            {courses.map((course: any) => {
              const lc = levelColor(course.level);
              const courseName = language === "ar" ? course.title_ar || course.title : course.title;

              if (viewMode === "grid") {
                return (
                  <div key={course.id} className="sc"
                    onClick={() => setSelCourse(course)}
                    style={{ background:"#fff", borderRadius:18, border:"1px solid #e5e7eb", overflow:"hidden", cursor:"pointer", boxShadow:"0 2px 8px rgba(0,0,0,.05)" }}>
                    <div style={{ height:120, overflow:"hidden", position:"relative", background:`linear-gradient(135deg,${G},${GM})` }}>
                      {course.image_url
                        ? <SafeImg src={course.image_url} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }}
                            fallback={<div style={{ height:"100%", display:"flex", alignItems:"center", justifyContent:"center" }}><BookOpen style={{ width:32, height:32, color:"rgba(255,255,255,.3)" }} /></div>} />
                        : <div style={{ height:"100%", display:"flex", alignItems:"center", justifyContent:"center" }}><BookOpen style={{ width:32, height:32, color:"rgba(255,255,255,.3)" }} /></div>
                      }
                      {isCourseLive(course.id) && <span style={{ position:"absolute", top:8, left:8, fontSize:9, fontWeight:800, padding:"3px 7px", borderRadius:20, background:"#ef4444", color:"#fff", animation:"pulse 1.5s infinite" }}>● LIVE</span>}
                    </div>
                    <div style={{ padding:"10px 12px 14px" }}>
                      {course.level && course.level !== "all" && (
                        <span style={{ fontSize:9, padding:"2px 7px", borderRadius:9, fontWeight:700, ...lc, display:"inline-block", marginBottom:6 }}>{lvLabel(course.level)}</span>
                      )}
                      <h3 style={{ fontSize:13, fontWeight:800, color:G, margin:"0 0 3px", lineHeight:1.4 }}>{courseName}</h3>
                      {course.title_ar && language !== "ar" && (
                        <p style={{ fontSize:11, color:GOLD, margin:"0 0 6px", fontFamily:"serif" }} dir="rtl">{course.title_ar}</p>
                      )}
                      {course.description && (
                        <p style={{ fontSize:11, color:"#9ca3af", margin:"0 0 10px", lineHeight:1.5, display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical" as any, overflow:"hidden" }}>
                          {course.description}
                        </p>
                      )}
                      <button style={{ width:"100%", padding:"8px", borderRadius:9, background:G, border:"none", color:"#fff", fontSize:11, fontWeight:700, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:4 }}>
                        <Layers style={{ width:11, height:11 }} />{t("View Subjects","عرض المواد")}
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={course.id} className="sc"
                  style={{ background:"#fff", borderRadius:18, border:"1px solid #e5e7eb", overflow:"hidden", boxShadow:"0 2px 8px rgba(0,0,0,.05)", cursor:"pointer" }}
                  onClick={() => setSelCourse(course)}>
                  <div style={{ width:"100%", height:150, position:"relative", background:`linear-gradient(135deg,${G},${GM})` }}>
                    {course.image_url
                      ? <SafeImg src={course.image_url} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }}
                          fallback={<div style={{ height:"100%", display:"flex", alignItems:"center", justifyContent:"center" }}><BookOpen style={{ width:32, height:32, color:"rgba(255,255,255,.3)" }} /></div>} />
                      : <div style={{ height:"100%", display:"flex", alignItems:"center", justifyContent:"center" }}><BookOpen style={{ width:32, height:32, color:"rgba(255,255,255,.3)" }} /></div>
                    }
                    {isCourseLive(course.id) && <span style={{ position:"absolute", top:8, left:8, fontSize:9, fontWeight:800, padding:"3px 7px", borderRadius:20, background:"#ef4444", color:"#fff", animation:"pulse 1.5s infinite" }}>● LIVE</span>}
                  </div>
                  <div style={{ padding:"14px 16px" }}>
                    {course.level && course.level !== "all" && (
                      <span style={{ fontSize:9, padding:"2px 7px", borderRadius:9, fontWeight:700, ...lc, display:"inline-block", marginBottom:6 }}>{lvLabel(course.level)}</span>
                    )}
                    <h3 style={{ fontSize:14, fontWeight:800, color:G, margin:"0 0 2px" }}>{courseName}</h3>
                    {course.title_ar && language !== "ar" && (
                      <p style={{ fontSize:12, color:GOLD, margin:"0 0 4px", fontFamily:"serif" }} dir="rtl">{course.title_ar}</p>
                    )}
                    {course.description && (
                      <p style={{ fontSize:12, color:"#9ca3af", margin:"0 0 10px", lineHeight:1.5, display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical" as any, overflow:"hidden" }}>
                        {course.description}
                      </p>
                    )}
                    <div style={{ display:"flex", alignItems:"center", gap:6, color:GM, fontSize:12, fontWeight:700 }}>
                      <Layers style={{ width:12, height:12 }} />{t("View Subjects","عرض المواد")} <ChevronRight style={{ width:14, height:14 }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {!loadCourse && courses.length === 0 && (
          <div style={{ background:"#fff", borderRadius:18, padding:"60px 20px", textAlign:"center", border:"1px solid #e5e7eb" }}>
            <GraduationCap style={{ width:52, height:52, color:"#d1d5db", margin:"0 auto 14px" }} />
            <div style={{ fontSize:17, color:G, fontWeight:700, marginBottom:6 }}>
              {isPrivileged
                ? (isTeacherScope ? t("No courses assigned to you yet", "لا توجد دورات مسندة إليك بعد") : t("No courses yet", "لا توجد دورات بعد"))
                : t("No courses available for your level yet", "لا توجد دورات لمستواك بعد")}
            </div>
            {!isPrivileged && (
              <p style={{ fontSize:13, color:"#9ca3af", marginTop:6 }}>
                {t(
                  `Your current level is "${lvLabel(studentLevel)}". Courses for your level will appear here once the admin publishes them.`,
                  `مستواك الحالي هو "${lvLabel(studentLevel)}". ستظهر هنا الدورات المخصصة لمستواك عند نشرها.`
                )}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};


function SubjectCard({ subject, onClick, live, language, enrollment }: {
  subject: any; onClick: () => void; live: boolean; language: string;
  enrollment?: { status: "active" | "disenrolled"; is_compulsory: boolean } | null;
}) {
  const lc   = levelColor(subject.level);
  const name = language === "ar" ? subject.title_ar || subject.title : subject.title;
  return (
    <div className="sc"
      onClick={onClick}
      style={{ background:"#fff", borderRadius:16, border:"1px solid #e5e7eb", overflow:"hidden", cursor:"pointer", boxShadow:"0 2px 8px rgba(0,0,0,.05)" }}>
      <div style={{ height:110, overflow:"hidden", background:`linear-gradient(135deg,#0f2d1f,#1a4731)`, position:"relative" }}>
        {subject.image_url
          ? <SafeImg src={subject.image_url} alt="" style={{ width:"100%", height:"100%", objectFit:"cover" }}
              fallback={<div style={{ height:"100%", display:"flex", alignItems:"center", justifyContent:"center" }}><BookOpen style={{ width:28, height:28, color:"rgba(255,255,255,.25)" }} /></div>} />
          : <div style={{ height:"100%", display:"flex", alignItems:"center", justifyContent:"center" }}><BookOpen style={{ width:28, height:28, color:"rgba(255,255,255,.25)" }} /></div>
        }
        {live && <span style={{ position:"absolute", top:8, left:8, fontSize:9, fontWeight:800, padding:"3px 7px", borderRadius:20, background:"#ef4444", color:"#fff" }}>● LIVE</span>}
      </div>
      <div style={{ padding:"10px 12px 14px" }}>
        {subject.level && subject.level !== "all" && (
          <span style={{ fontSize:9, padding:"2px 7px", borderRadius:9, fontWeight:700, ...lc, display:"inline-block", marginBottom:5 }}>{subject.level}</span>
        )}
        {enrollment && !enrollment.is_compulsory && (
          <span style={{ fontSize:9, padding:"2px 7px", borderRadius:9, fontWeight:700, background:"#F0FDF4", color:"#15803D", border:"1px solid #86EFAC", display:"inline-block", marginBottom:5, marginLeft:4 }}>
            {language === "ar" ? "اختياري" : "Optional"}
          </span>
        )}
        {subject.title_ar && (
          <p style={{ fontSize:12, color:"#c9a84c", margin:"0 0 2px", fontFamily:"'Amiri',serif" }} dir="rtl">{subject.title_ar}</p>
        )}
        <h3 style={{ fontSize:13, fontWeight:800, color:"#0f2d1f", margin:"0 0 4px", lineHeight:1.4 }}>{name}</h3>
        {subject.description && (
          <p style={{ fontSize:11, color:"#9ca3af", margin:"0 0 8px", lineHeight:1.5, display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical" as any, overflow:"hidden" }}>
            {subject.description}
          </p>
        )}
        <button style={{ width:"100%", padding:"7px", borderRadius:9, background:"#0f2d1f", border:"none", color:"#fff", fontSize:11, fontWeight:700, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center", gap:4 }}>
          <BookOpen style={{ width:11, height:11 }} />Open Subject
        </button>
      </div>
    </div>
  );
}

function LevelLockedCard({ studentLevel, requiredLevel }: { studentLevel: string; requiredLevel: string }) {
  return (
    <div style={{ background:"#fff", borderRadius:16, padding:"40px 20px", textAlign:"center", border:"2px solid #FDE68A" }}>
      <Lock style={{ width:40, height:40, color:"#f59e0b", margin:"0 auto 14px" }} />
      <p style={{ fontWeight:700, fontSize:15, color:"#92400E", marginBottom:8 }}>
        This course is for {lvLabel(requiredLevel)} students
      </p>
      <p style={{ fontSize:13, color:"#9ca3af" }}>
        Your current level is <strong>{lvLabel(studentLevel)}</strong>. Contact your instructor to upgrade your level.
      </p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SUBJECT REGISTRATION SETTINGS — the one place students enroll/disenroll
// from optional subjects, grouped by course. Opened from the gear icon next
// to the grid/list toggle (and from any "manage in Settings" prompt).
// ─────────────────────────────────────────────────────────────────────────────
function EnrollmentSettingsModal({
  open, onClose, courses, subjectsByCourse, getEnrollment, onToggleEnrollment, onSaveSelections, togglingSubjectId, language, t,
}: {
  open: boolean;
  onClose: () => void;
  courses: any[];
  subjectsByCourse: Record<string, any[]>;
  getEnrollment: (subjectId: string) => { status: "active" | "disenrolled"; is_compulsory: boolean } | null;
  onToggleEnrollment: (subjectId: string, makeActive: boolean) => void;
  togglingSubjectId: string | null;
  language: string;
  t: (en: string, ar: string) => string;
}) {
  if (!open) return null;
  const coursesWithSubjects = courses.filter((c: any) => (subjectsByCourse[c.id] || []).length > 0);

  return (
    <div
      onClick={onClose}
      style={{ position:"fixed", inset:0, background:"rgba(15,45,31,.55)", zIndex:200, display:"flex", alignItems:"flex-end", justifyContent:"center" }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ background:"#fff", width:"100%", maxWidth:520, maxHeight:"85vh", overflowY:"auto", borderRadius:"20px 20px 0 0", padding:"18px 16px 28px", fontFamily:"'Cairo',sans-serif" }}
      >
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:6 }}>
          <h2 style={{ fontSize:16, fontWeight:800, color:G, margin:0, display:"flex", alignItems:"center", gap:8 }}>
            <Settings style={{ width:16, height:16 }} />
            {t("Subject Registration", "تسجيل المواد")}
          </h2>
          <button onClick={onClose} style={{ background:"none", border:"none", cursor:"pointer", color:"#9ca3af", padding:4 }}>
            <X style={{ width:18, height:18 }} />
          </button>
        </div>
        <div style={{ margin:"10px 0 16px" }}><TermSwitcher /></div>\n        <p style={{ fontSize:12, color:"#9ca3af", margin:"0 0 16px", lineHeight:1.5 }}>
          {t(
            "Choose which optional subjects you're enrolled in. Compulsory subjects for your level can't be turned off.",
            "اختر المواد الاختيارية التي ترغب بالتسجيل فيها. لا يمكن إلغاء المواد الإلزامية لمستواك."
          )}
        </p>

        {coursesWithSubjects.length === 0 && (
          <p style={{ fontSize:13, color:"#9ca3af", textAlign:"center", padding:"30px 0" }}>
            {t("No subjects available yet.", "لا توجد مواد متاحة بعد.")}
          </p>
        )}

        {coursesWithSubjects.map((course: any) => {
          const subs = subjectsByCourse[course.id] || [];
          const courseName = language === "ar" ? course.title_ar || course.title : course.title;
          return (
            <div key={course.id} style={{ marginBottom:18 }}>
              <p style={{ fontSize:11, fontWeight:700, color:"#6b7280", textTransform:"uppercase" as const, letterSpacing:.5, margin:"0 0 8px" }}>
                {courseName}
              </p>
              <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
                {subs.map((sub: any) => {
                  const enrollment = getEnrollment(sub.id);
                  const name = language === "ar" ? sub.title_ar || sub.title : sub.title;
                  const isOptional = !!enrollment && !enrollment.is_compulsory;
                  const isActive = !enrollment || enrollment.status === "active";
                  const toggling = togglingSubjectId === sub.id;
                  return (
                    <div key={sub.id} style={{
                      display:"flex", alignItems:"center", justifyContent:"space-between", gap:10,
                      padding:"10px 12px", borderRadius:12, border:"1px solid #e5e7eb",
                      background: isActive ? "#fff" : "#F9FAFB",
                    }}>
                      <div style={{ minWidth:0 }}>
                        <p style={{ fontSize:13, fontWeight:700, color:"#111827", margin:"0 0 3px", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
                          {name}
                        </p>
                        <span style={{
                          fontSize:9, fontWeight:700, padding:"1px 7px", borderRadius:20,
                          background: isOptional ? "#F0FDF4" : "#FEF2F2",
                          color: isOptional ? "#15803D" : "#B91C1C",
                          border: `1px solid ${isOptional ? "#86EFAC" : "#FCA5A5"}`,
                        }}>
                          {isOptional ? t("Optional", "اختياري") : t("Compulsory", "إلزامي")}
                        </span>
                      </div>
                      <label style={{ display:"flex", alignItems:"center", gap:8, flexShrink:0, fontSize:11, fontWeight:700, color:isOptional ? "#15803D" : "#B91C1C" }}>
                        <input type="checkbox" checked={isOptional ? isActive : true} disabled={!isOptional || togglingSubjectId === "saving"}
                          onChange={e => setDraft(prev => ({ ...prev, [sub.id]: e.target.checked }))}
                          style={{ width:19, height:19, accentColor:"#0f5132" }} />
                        {isOptional ? t("Optional", "اختياري") : t("Compulsory", "إلزامي")}
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default LearningHub;
