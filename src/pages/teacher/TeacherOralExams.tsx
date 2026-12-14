import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useStaffTermId, useStaffTermKey } from "@/hooks/useCurrentTermId";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { lockReload, unlockReload } from "@/lib/reloadGuard";
import { useAcademicLevels } from "@/hooks/useAcademicLevels";
import { LiveKitRoom, VideoConference, RoomAudioRenderer, useRoomContext } from "@livekit/components-react";
import "@livekit/components-styles";
import { CameraUnmirrorEngine, RoomSettingsModal, sendOralSignal, playOralSignalTone } from "@/components/classroom/classroomComponents";
import { Mic, Plus, Trash2, Clock, Radio, CheckCircle2, XCircle, Loader2, ChevronRight, Shuffle, Send, Menu, X, Wand2, Hash, SkipForward, Settings, Eye, EyeOff, Users, GraduationCap, UserCheck, Star, Play, Pause, Square, AlertTriangle, Save } from "lucide-react";

// A mirrored raw camera feed is baked into the published video, so teachers
// with that driver quirk need the same opt-in fix as students.
const OralRoomSettingsButton = () => {
  const room = useRoomContext();
  const [open, setOpen] = useState(false);
  return (
    <>
      <CameraUnmirrorEngine />
      <button onClick={() => setOpen(true)} style={{ position: "absolute", top: 56, right: 14, zIndex: 30, pointerEvents: "auto", background: "rgba(255,255,255,0.16)", border: "none", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", cursor: "pointer", backdropFilter: "blur(6px)" }} title="Settings — camera looks backwards?">
        <Settings size={15} />
      </button>
      {open && <RoomSettingsModal onClose={() => setOpen(false)} room={room} />}
    </>
  );
};

// The control drawer is a sibling of <LiveKitRoom>, so it reaches the room through this ref.
const OralRoomRefBridge = ({ liveRoomRef }: { liveRoomRef: { current: any } }) => {
  const room = useRoomContext();
  useEffect(() => { liveRoomRef.current = room; return () => { liveRoomRef.current = null; }; }, [room, liveRoomRef]);
  return null;
};

const G = "#064E3B";
const GM = "#075E54";
const GOLD = "#C9A84C";

type Tab = "setup" | "manage" | "live";

const STATUS_COLORS: Record<string, string> = {
  open: "#9ca3af", booked: "#3b82f6", waiting: "#f59e0b", admitted: "#8b5cf6",
  in_progress: "#dc2626", completed: "#16a34a", no_show: "#6b7280", cancelled: "#6b7280",
};

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { hour12: true, weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

import { AiGenerator, EditorHeader, StageBlock, card, choice, field, primaryBtn, type Step } from "./oral-exam/EditorParts";

const TeacherOralExams = () => {
  const { user } = useAuth();
  const staffTermId = useStaffTermId();
  const staffTermKey = useStaffTermKey();
  const { toast } = useToast();
  const { data: academicLevels = [] } = useAcademicLevels();
  const location = useLocation();
  const isAdminContext = location.pathname.startsWith("/admin");

  const [tab, setTab] = useState<Tab>("setup");
  const [loading, setLoading] = useState(true);
  const [exams, setExams] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>("");
  const [creatorNames, setCreatorNames] = useState<Record<string, string>>({});

  const [slots, setSlots] = useState<any[]>([]);
  const [sets, setSets] = useState<any[]>([]);
  const [session, setSession] = useState<any>(null);
  const [manageSubTab, setManageSubTab] = useState<"settings" | "slots" | "questions">("slots");
  const [showCreateForm, setShowCreateForm] = useState(false);

  const selectedExam = exams.find(e => e.id === selectedExamId);

  const loadExams = useCallback(async () => {
    if (!user || !staffTermId) return;

    let subjectsList: any[] = [];
    let examsData: any[] = [];

    if (isAdminContext) {
      const [{ data: allSubjects }, { data: ex }] = await Promise.all([
        supabase.from("subjects").select("id, title, title_ar"),
        supabase.from("exams").select("id, title, title_ar, subject_id, passing_score, exam_mode, type, is_published, oral_assignment_mode, level, created_by" as any).eq("exam_mode" as any, "oral").order("created_at", { ascending: false }),
      ]);
      subjectsList = allSubjects || [];
      examsData = (ex as any) || [];
    } else {
      const [{ data: owned }, { data: ttSlots }, { data: ex }] = await Promise.all([
        supabase.from("subjects").select("id, title, title_ar").eq("teacher_id", user.id),
        supabase.from("subject_timetable" as any).select("subject_id, teacher_id, teacher_ids").eq("term_id", staffTermId!),
        supabase.from("exams").select("id, title, title_ar, subject_id, passing_score, exam_mode, type, is_published, oral_assignment_mode, level, created_by" as any).eq("exam_mode" as any, "oral").eq("created_by", user.id).order("created_at", { ascending: false }),
      ]);

      const mySubjectIds = new Set<string>((owned || []).map((s: any) => s.id));
      (ttSlots || []).forEach((s: any) => {
        if (s.subject_id && (s.teacher_id === user.id || (Array.isArray(s.teacher_ids) && s.teacher_ids.includes(user.id)))) {
          mySubjectIds.add(s.subject_id);
        }
      });

      const ownedIds = new Set((owned || []).map((s: any) => s.id));
      const missingIds = [...mySubjectIds].filter(id => !ownedIds.has(id));
      let extra: any[] = [];
      if (missingIds.length > 0) {
        const { data: extraSubs } = await supabase.from("subjects").select("id, title, title_ar").in("id", missingIds);
        extra = extraSubs || [];
      }
      subjectsList = [...(owned || []), ...extra];
      examsData = (ex as any) || [];
    }

    setSubjects(subjectsList);
    setExams(examsData);

    const creatorIds = [...new Set(examsData.map((e: any) => e.created_by).filter(Boolean))];
    if (creatorIds.length > 0) {
      const { data: profs } = await supabase.from("profiles").select("user_id, full_name").in("user_id", creatorIds);
      const byId: Record<string, string> = {};
      (profs || []).forEach((p: any) => { byId[p.user_id] = p.full_name; });
      setCreatorNames(byId);
    }

    if (!selectedExamId && examsData.length > 0) setSelectedExamId(examsData[0].id);
  }, [user, selectedExamId, isAdminContext]);

  const loadStudents = useCallback(async () => {
    const { data: roleRows } = await supabase.from("user_roles").select("user_id").eq("role", "student");
    const ids = (roleRows || []).map((r: any) => r.user_id);
    if (ids.length === 0) return setStudents([]);
    const { data: profiles } = await supabase.from("profiles").select("user_id, full_name, email").in("user_id", ids);
    setStudents(profiles || []);
  }, []);

  const loadExamData = useCallback(async () => {
    if (!selectedExamId) { setSlots([]); setSets([]); setSession(null); return; }
    const [{ data: slotsData }, { data: setsData }, { data: sessionData }] = await Promise.all([
      supabase.from("oral_exam_slots" as any).select("*").eq("exam_id", selectedExamId).order("start_at"),
      supabase.from("oral_question_sets" as any)
        .select("*, oral_question_set_stages(id, title, title_ar, sort_order, time_limit_seconds), oral_question_set_items(id, question_id, stage_id, sort_order, exam_questions(id, question_text, question_text_ar, points))")
        .eq("exam_id", selectedExamId).order("created_at"),
      supabase.from("oral_exam_sessions" as any).select("*").eq("exam_id", selectedExamId).maybeSingle(),
    ]);
    setSlots((slotsData as any) || []);
    setSets((setsData as any) || []);
    setSession(sessionData as any);

    const studentIds = [...new Set(((slotsData as any) || []).map((s: any) => s.student_id).filter(Boolean))];
    if (studentIds.length) {
      const { data: profs } = await supabase.from("profiles").select("user_id, full_name").in("user_id", studentIds);
      const byId: Record<string, string> = {};
      (profs || []).forEach((p: any) => { byId[p.user_id] = p.full_name; });
      setSlots(((slotsData as any) || []).map((s: any) => ({ ...s, student_name: s.student_id ? byId[s.student_id] : null })));
    }
  }, [selectedExamId]);

  useEffect(() => { (async () => { setLoading(true); await Promise.all([loadExams(), loadStudents()]); setLoading(false); })(); }, [loadExams, loadStudents]);
  useEffect(() => { loadExamData(); }, [loadExamData]);

  useEffect(() => {
    if (tab !== "live" || !selectedExamId) return;
    const channel = supabase.channel(`oral-exam-${selectedExamId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "oral_exam_slots", filter: `exam_id=eq.${selectedExamId}` }, loadExamData)
      .on("postgres_changes", { event: "*", schema: "public", table: "oral_exam_sessions", filter: `exam_id=eq.${selectedExamId}` }, loadExamData)
      .subscribe();
    const interval = setInterval(loadExamData, 8000);
    return () => { supabase.removeChannel(channel); clearInterval(interval); };
  }, [tab, selectedExamId, loadExamData]);

  const [newExam, setNewExam] = useState<{ title: string; subject_id: string; passing_score: string; type: "test" | "exam" }>({ title: "", subject_id: "", passing_score: "50", type: "exam" });
  const createExam = async () => {
    if (!newExam.title.trim()) return toast({ title: "Enter a title", variant: "destructive" });
    const { data, error } = await supabase.from("exams").insert({
      title: newExam.title.trim(),
      subject_id: newExam.subject_id || null,
      passing_score: Number(newExam.passing_score) || 50,
      exam_mode: "oral", type: newExam.type, is_published: false, created_by: user!.id,
    } as any).select().single();
    if (error) return toast({ title: "Could not create exam", description: error.message, variant: "destructive" });
    const [{ error: sessionError }, { error: setError }] = await Promise.all([
      supabase.from("oral_exam_sessions" as any).insert({ exam_id: data.id, created_by: user!.id }),
      supabase.from("oral_question_sets" as any).insert({
        exam_id: data.id, title: newExam.title.trim() + " Questions", created_by: user!.id,
      }),
    ]);
    if (sessionError) toast({ title: "Exam created; session setup needs attention", description: sessionError.message, variant: "destructive" });
    if (setError) toast({ title: "Exam created; add its question bank in Questions", description: setError.message, variant: "destructive" });
    else toast({ title: "Examination created", description: "Next, schedule students and add the questions." });
    setNewExam({ title: "", subject_id: "", passing_score: "50", type: "exam" });
    setShowCreateForm(false);
    setManageSubTab("slots");
    await loadExams();
    setSelectedExamId(data.id);
    setTab("manage");
  };

  const togglePublish = async () => {
    if (!selectedExam) return;
    const next = !selectedExam.is_published;
    const { error } = await supabase.from("exams").update({ is_published: next }).eq("id", selectedExam.id);
    if (error) return toast({ title: "Could not update", description: error.message, variant: "destructive" });
    toast({ title: next ? "Exam published — students can now see it" : "Exam moved back to draft" });
    await loadExams();
  };

  const setAssignmentMode = async (mode: "all" | "level" | "individual", level?: string) => {
    if (!selectedExam) return;
    const patch: any = { oral_assignment_mode: mode };
    if (mode === "level") patch.level = level || null;
    if (mode !== "level") patch.level = null;
    const { error } = await supabase.from("exams").update(patch).eq("id", selectedExam.id);
    if (error) return toast({ title: "Could not update audience", description: error.message, variant: "destructive" });
    await loadExams();
  };

  const [slotForm, setSlotForm] = useState({ date: "", time: "", duration: "15", mode: "open", student_id: "", count: "1" });
  useEffect(() => {
    if (selectedExam?.oral_assignment_mode === "individual" && slotForm.mode === "open") {
      setSlotForm(f => ({ ...f, mode: "allocated" }));
    }
  }, [selectedExam?.oral_assignment_mode, slotForm.mode]);
  const createSlots = async () => {
    if (!selectedExamId) return toast({ title: "Pick or create an exam first", variant: "destructive" });
    if (!slotForm.date || !slotForm.time) return toast({ title: "Pick a date and time", variant: "destructive" });
    const startBase = new Date(`${slotForm.date}T${slotForm.time}`);
    const duration = Number(slotForm.duration) || 15;
    const count = slotForm.mode === "open" ? Math.max(1, Number(slotForm.count) || 1) : 1;

    const rows = Array.from({ length: count }).map((_, i) => {
      const start = new Date(startBase.getTime() + i * duration * 60000);
      const end = new Date(start.getTime() + duration * 60000);
      return {
        exam_id: selectedExamId,
        start_at: start.toISOString(),
        end_at: end.toISOString(),
        student_id: slotForm.mode === "allocated" ? slotForm.student_id : null,
        status: slotForm.mode === "allocated" ? "booked" : "open",
        created_by: user!.id,
      };
    });
    if (slotForm.mode === "allocated" && !slotForm.student_id) return toast({ title: "Pick a student to allocate", variant: "destructive" });

    const { error } = await supabase.from("oral_exam_slots" as any).insert(rows);
    if (error) return toast({ title: "Could not create slot(s)", description: error.message, variant: "destructive" });
    toast({ title: count > 1 ? `${count} open slots created` : "Slot created" });
    setSlotForm({ ...slotForm, student_id: "" });
    loadExamData();
  };

  const cancelSlot = async (id: string) => {
    await supabase.from("oral_exam_slots" as any).update({ status: "cancelled" }).eq("id", id);
    loadExamData();
  };

  const [newSetTitle, setNewSetTitle] = useState("");
  const [newQ, setNewQ] = useState<Record<string, { text: string; text_ar: string; points: string }>>({});
  const [newStageTitle, setNewStageTitle] = useState<Record<string, string>>({});
  const [topStageSetId, setTopStageSetId] = useState<string | null>(null);
  const [showSeparateSet, setShowSeparateSet] = useState(false);
  const [aiMode, setAiMode] = useState<Record<string, "prompt" | "paste">>({});
  const [aiInput, setAiInput] = useState<Record<string, string>>({});
  const [aiCount, setAiCount] = useState<Record<string, string>>({});
  const [aiLoading, setAiLoading] = useState<Record<string, boolean>>({});
  const [stageAiOpen, setStageAiOpen] = useState<Record<string, boolean>>({});
  const [stageAiMode, setStageAiMode] = useState<Record<string, "prompt" | "paste">>({});
  const [stageAiInput, setStageAiInput] = useState<Record<string, string>>({});
  const [stageAiCount, setStageAiCount] = useState<Record<string, string>>({});
  const [stageAiLoading, setStageAiLoading] = useState<Record<string, boolean>>({});

  const [savingSet, setSavingSet] = useState<Record<string, boolean>>({});
  const hasDraftText = (q?: { text?: string; text_ar?: string }) => !!(q?.text?.trim() || q?.text_ar?.trim());
  const pendingDraftsFor = (setId: string) =>
    Object.entries(newQ).filter(([k, q]) => k.startsWith(`${setId}::`) && hasDraftText(q));
  const totalPendingDrafts = Object.values(newQ).filter(hasDraftText).length;

  useEffect(() => {
    if (!totalPendingDrafts) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [totalPendingDrafts]);

  const saveSetQuestions = async (setId: string) => {
    if (savingSet[setId]) return;
    setSavingSet(prev => ({ ...prev, [setId]: true }));
    try {
      // Marks, time and name fields save on blur, so flush the focused one first.
      (document.activeElement as HTMLElement | null)?.blur?.();
      await new Promise(r => setTimeout(r, 250));

      const drafts = pendingDraftsFor(setId);
      const set = sets.find(s => s.id === setId);
      const countByStage: Record<string, number> = {};
      (set?.oral_question_set_items || []).forEach((it: any) => {
        const k = it.stage_id || "none";
        countByStage[k] = (countByStage[k] || 0) + 1;
      });

      const savedKeys: string[] = [];
      let failed = 0;
      let lastError = "";
      for (const [key, q] of drafts) {
        const stageKey = key.split("::")[1] || "none";
        const stageId = stageKey === "none" ? null : stageKey;
        const sortOrder = countByStage[stageKey] || 0;
        const { data: question, error } = await supabase.from("exam_questions").insert({
          exam_id: selectedExamId, question_type: "essay", question_text: q.text?.trim() || "",
          question_text_ar: q.text_ar?.trim() || null, points: Number(q.points) || 1, sort_order: sortOrder,
        } as any).select().single();
        if (error || !question) { failed++; lastError = error?.message || "Insert failed"; continue; }
        const { error: itemErr } = await supabase.from("oral_question_set_items" as any).insert({
          set_id: setId, question_id: question.id, stage_id: stageId, sort_order: sortOrder,
        });
        if (itemErr) {
          await supabase.from("exam_questions").delete().eq("id", question.id);
          failed++; lastError = itemErr.message; continue;
        }
        countByStage[stageKey] = sortOrder + 1;
        savedKeys.push(key);
      }

      if (savedKeys.length) {
        setNewQ(prev => { const next = { ...prev }; savedKeys.forEach(k => delete next[k]); return next; });
      }
      await loadExamData();

      if (failed > 0) {
        toast({
          title: `Saved ${savedKeys.length}, but ${failed} failed`,
          description: `${lastError} — the failed question${failed > 1 ? "s are" : " is"} still in the form, tap Save again.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Saved",
          description: savedKeys.length
            ? `${savedKeys.length} new question${savedKeys.length > 1 ? "s" : ""} saved — they're in the exam room now.`
            : "Everything is saved — nothing pending.",
        });
      }
    } finally {
      setSavingSet(prev => ({ ...prev, [setId]: false }));
    }
  };

  const createSet = async () => {
    if (!newSetTitle.trim() || !selectedExamId) return;
    if (sets.length > 0) {
      const ok = window.confirm(
        `You already have ${sets.length} question set${sets.length > 1 ? "s" : ""} for this exam.\n\n` +
        `A SET is a full alternate version of the whole exam — each student only ever gets ONE set, picked at random. ` +
        `If you're adding a new topic or round (e.g. "Recitation" after "Memorization") to the SAME exam, use "Add Stage" inside the existing set instead — otherwise students will only ever see one or the other, never both.\n\n` +
        `Continue creating a separate set "${newSetTitle.trim()}" anyway?`
      );
      if (!ok) return;
    }
    const { error } = await supabase.from("oral_question_sets" as any).insert({ exam_id: selectedExamId, title: newSetTitle.trim(), created_by: user!.id });
    if (error) return toast({ title: "Could not create set", description: error.message, variant: "destructive" });
    setNewSetTitle("");
    loadExamData();
  };

  const deleteSet = async (id: string) => {
    await supabase.from("oral_question_sets" as any).delete().eq("id", id);
    loadExamData();
  };

  const addStage = async (setId: string) => {
    const set = sets.find(s => s.id === setId);
    const sortOrder = (set?.oral_question_set_stages || []).length;
    const title = newStageTitle[setId]?.trim() || `Stage ${sortOrder + 1}`;
    const { error } = await supabase.from("oral_question_set_stages" as any).insert({ set_id: setId, title, sort_order: sortOrder, created_by: user!.id });
    if (error) return toast({ title: "Could not add stage", description: error.message, variant: "destructive" });
    setNewStageTitle({ ...newStageTitle, [setId]: "" });
    loadExamData();
  };

  const deleteStage = async (stageId: string) => {
    await supabase.from("oral_question_set_stages" as any).delete().eq("id", stageId);
    loadExamData();
  };

  const setStageTimeLimit = async (stageId: string, minutes: string) => {
    const mins = parseFloat(minutes);
    const seconds = !minutes || isNaN(mins) || mins <= 0 ? null : Math.round(mins * 60);
    const { error } = await supabase.from("oral_question_set_stages" as any).update({ time_limit_seconds: seconds }).eq("id", stageId);
    if (error) toast({ title: "Could not set time limit", description: error.message, variant: "destructive" });
    loadExamData();
  };

  const renameStage = async (stageId: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    const { error } = await supabase.from("oral_question_set_stages" as any).update({ title: clean }).eq("id", stageId);
    if (error) toast({ title: "Could not rename stage", description: error.message, variant: "destructive" });
    loadExamData();
  };

  const setStageMaxPoints = async (stageId: string, value: string) => {
    const n = parseFloat(value);
    const maxPoints = !value || isNaN(n) || n < 0 ? null : n;
    const { error } = await supabase.from("oral_question_set_stages" as any).update({ max_points: maxPoints }).eq("id", stageId);
    if (error) toast({ title: "Could not set marks", description: error.message, variant: "destructive" });
    loadExamData();
  };

  const addQuestion = async (setId: string, stageId: string | null) => {
    const key = `${setId}::${stageId || "none"}`;
    const q = newQ[key];
    if (!q?.text?.trim()) return;
    const { data: question, error } = await supabase.from("exam_questions").insert({
      exam_id: selectedExamId, question_type: "essay", question_text: q.text.trim(),
      question_text_ar: q.text_ar?.trim() || null, points: Number(q.points) || 1, sort_order: 0,
    } as any).select().single();
    if (error) return toast({ title: "Could not add question", description: error.message, variant: "destructive" });
    await supabase.from("oral_question_set_items" as any).insert({ set_id: setId, question_id: question.id, stage_id: stageId });
    setNewQ({ ...newQ, [key]: { text: "", text_ar: "", points: "1" } });
    loadExamData();
  };

  const deleteItem = async (itemId: string) => {
    await supabase.from("oral_question_set_items" as any).delete().eq("id", itemId);
    loadExamData();
  };

  const generateAIQuestions = async (setId: string) => {
    const mode = aiMode[setId] || "prompt";
    const input = aiInput[setId]?.trim();
    if (!input) return toast({ title: mode === "paste" ? "Paste some questions first" : "Describe what you want first", variant: "destructive" });

    const count = aiCount[setId]?.trim() ? Number(aiCount[setId]) : undefined;

    setAiLoading({ ...aiLoading, [setId]: true });
    const { data, error } = await supabase.functions.invoke("tahleem-ai", {
      body: { action: "oral_questions", prompt: input, context: { mode, count } },
    });
    setAiLoading({ ...aiLoading, [setId]: false });

    if (error || data?.error) return toast({ title: "AI generation failed", description: error?.message || data?.error, variant: "destructive" });
    const stages = data?.stages;
    if (!Array.isArray(stages) || stages.length === 0) return toast({ title: "AI didn't return any questions — try rephrasing", variant: "destructive" });

    const set = sets.find(s => s.id === setId);
    let stageOrder = (set?.oral_question_set_stages || []).length;

    for (const st of stages) {
      const { data: stageRow, error: stageErr } = await supabase.from("oral_question_set_stages" as any).insert({
        set_id: setId, title: st.title || `Stage ${stageOrder + 1}`, title_ar: st.title_ar || null, sort_order: stageOrder, created_by: user!.id,
      }).select().single();
      stageOrder++;
      if (stageErr || !stageRow) continue;

      const questions = Array.isArray(st.questions) ? st.questions : [];
      for (let qIdx = 0; qIdx < questions.length; qIdx++) {
        const q = questions[qIdx];
        if (!q?.question_text && !q?.question_text_ar) continue;
        const { data: qRow, error: qErr } = await supabase.from("exam_questions").insert({
          exam_id: selectedExamId, question_type: "essay",
          question_text: q.question_text || "", question_text_ar: q.question_text_ar || null,
          points: Number(q.points) || 1, sort_order: qIdx,
        } as any).select().single();
        if (qErr || !qRow) continue;
        await supabase.from("oral_question_set_items" as any).insert({ set_id: setId, question_id: qRow.id, stage_id: stageRow.id, sort_order: qIdx });
      }
    }

    toast({ title: "Questions added", description: `${stages.length} stage(s) from AI` });
    setAiInput({ ...aiInput, [setId]: "" });
    loadExamData();
  };

  const generateAIQuestionsForStage = async (setId: string, stageId: string, existingCount: number) => {
    const mode = stageAiMode[stageId] || "prompt";
    const input = stageAiInput[stageId]?.trim();
    if (!input) return toast({ title: mode === "paste" ? "Paste some questions first" : "Describe what you want first", variant: "destructive" });

    const count = stageAiCount[stageId]?.trim() ? Number(stageAiCount[stageId]) : undefined;

    setStageAiLoading({ ...stageAiLoading, [stageId]: true });
    const { data, error } = await supabase.functions.invoke("tahleem-ai", {
      body: { action: "oral_questions", prompt: input, context: { mode, count } },
    });
    setStageAiLoading({ ...stageAiLoading, [stageId]: false });

    if (error || data?.error) return toast({ title: "AI generation failed", description: error?.message || data?.error, variant: "destructive" });
    const questions = data?.stages?.[0]?.questions;
    if (!Array.isArray(questions) || questions.length === 0) return toast({ title: "AI didn't return any questions — try rephrasing", variant: "destructive" });

    let sortOrder = existingCount;
    let added = 0;
    for (const q of questions) {
      if (!q?.question_text && !q?.question_text_ar) continue;
      const { data: qRow, error: qErr } = await supabase.from("exam_questions").insert({
        exam_id: selectedExamId, question_type: "essay",
        question_text: q.question_text || "", question_text_ar: q.question_text_ar || null,
        points: Number(q.points) || 1, sort_order: sortOrder,
      } as any).select().single();
      if (qErr || !qRow) continue;
      await supabase.from("oral_question_set_items" as any).insert({ set_id: setId, question_id: qRow.id, stage_id: stageId, sort_order: sortOrder });
      sortOrder++;
      added++;
    }

    toast({ title: added > 0 ? `${added} question(s) added` : "Nothing was added", variant: added > 0 ? undefined : "destructive" });
    setStageAiInput({ ...stageAiInput, [stageId]: "" });
    setStageAiOpen({ ...stageAiOpen, [stageId]: false });
    loadExamData();
  };

  const [joinedLive, setJoinedLive] = useState(false);
  const [lkToken, setLkToken] = useState<{ token: string; url: string } | null>(null);
  const [drawnStages, setDrawnStages] = useState<any[]>([]);
  const [scores, setScores] = useState<Record<string, { points: string; feedback: string }>>({});
  const [overallFeedback, setOverallFeedback] = useState("");
  const [submittingScore, setSubmittingScore] = useState(false);

  useEffect(() => {
    lockReload("oral-exam-teacher");
    return () => unlockReload("oral-exam-teacher");
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (tab !== "live" || !selectedExamId) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [tab, selectedExamId]);

  const hasAnyQuestion = sets.some((s: any) =>
    (s.oral_question_set_items || []).length > 0
  );
  const examReadyForLive = !!selectedExam?.is_published && slots.length > 0 && hasAnyQuestion;
  const examNotReadyReason = !selectedExam?.is_published
    ? "Publish this exam first"
    : slots.length === 0
    ? "Add at least one time slot first"
    : !hasAnyQuestion
    ? "Add at least one question to a question set first"
    : undefined;

  const waitingSlots = slots.filter(s => s.status === "waiting");
  const admittedSlots = useMemo(
    () => slots.filter(s => s.status === "admitted").sort((a, b) => (a.queue_number || 0) - (b.queue_number || 0)),
    [slots]
  );
  const currentSlot = slots.find(s => s.id === session?.current_slot_id && s.status === "in_progress");
  const drawnQuestions = useMemo(() => drawnStages.flatMap((st: any) => st.questions || []), [drawnStages]);
  const currentSetStages = useMemo(
    () => currentSlot?.drawn_set_id ? [...(sets.find(s => s.id === currentSlot.drawn_set_id)?.oral_question_set_stages || [])].sort((a, b) => a.sort_order - b.sort_order) : [],
    [currentSlot, sets]
  );
  const currentStageIdx = currentSetStages.findIndex(st => st.id === session?.current_stage_id);
  const isLastOralStage = currentSetStages.length === 0 || currentStageIdx === currentSetStages.length - 1;

  const activeOralStage = (currentSlot?.drawn_set_id && session?.current_stage_id)
    ? drawnStages.find((st: any) => st.stage_id === session.current_stage_id)
    : null;
  const activeStageScored = !activeOralStage || (activeOralStage.questions || []).length === 0 ||
    (activeOralStage.questions as any[]).every(q => {
      const v = scores[q.id]?.points;
      return v !== undefined && v !== "" && !isNaN(Number(v));
    });
  const allQuestionsScored = drawnQuestions.every((q: any) => {
    const v = scores[q.id]?.points;
    return v !== undefined && v !== "" && !isNaN(Number(v));
  });

  const reviewMaxTotal = drawnQuestions.reduce((sum: number, q: any) => sum + (Number(q.points) || 0), 0);
  const reviewAwardedTotal = drawnQuestions.reduce((sum: number, q: any) => {
    const v = scores[q.id]?.points;
    return sum + (v !== undefined && v !== "" && !isNaN(Number(v)) ? Number(v) : 0);
  }, 0);

  const admit = async (slotId: string) => {
    const { error } = await supabase.rpc("admit_oral_student" as any, { p_slot_id: slotId });
    if (error) toast({ title: "Could not admit", description: error.message, variant: "destructive" });
    loadExamData();
  };

  const callIn = async (slotId: string) => {
    if (!session) return;
    const { error } = await supabase.rpc("call_oral_student" as any, { p_session_id: session.id, p_slot_id: slotId });
    if (error) return toast({ title: "Could not call student", description: error.message, variant: "destructive" });
    loadExamData();
  };

  const noShow = async (slotId: string) => {
    await supabase.rpc("mark_oral_no_show" as any, { p_slot_id: slotId });
    loadExamData();
  };

  const liveRoomRef = useRef<any>(null);

  const startStageTimer = async () => {
    if (!session) return;
    const { data, error } = await supabase.rpc("start_oral_stage_timer" as any, { p_session_id: session.id });
    if (error) return toast({ title: "Could not start timer", description: error.message, variant: "destructive" });
    setSession(data);
  };

  const flashError = () => {
    if (!currentSlot) return;
    playOralSignalTone("error");
    sendOralSignal(liveRoomRef.current, "oral_error");
  };

  const flashStop = () => {
    if (!currentSlot) return;
    playOralSignalTone("stop");
    sendOralSignal(liveRoomRef.current, "oral_stop");
  };

  const setStage = async (stageId: string | null) => {
    if (!session) return;
    if (currentSlot && stageId !== session.current_stage_id && !activeStageScored) {
      return toast({ title: "Award a mark first", description: "Enter points for this stage's question before moving on.", variant: "destructive" });
    }
    const { error } = await supabase.rpc("set_oral_stage" as any, { p_session_id: session.id, p_stage_id: stageId });
    if (error) return toast({ title: "Could not change stage", description: error.message, variant: "destructive" });
    loadExamData();
  };

  const goNext = async () => {
    if (!currentSlot) {
      const next = admittedSlots[0];
      if (!next) return toast({ title: "No admitted students waiting" });
      return callIn(next.id);
    }
    if (currentSetStages.length === 0) return;
    const idx = currentSetStages.findIndex(st => st.id === session?.current_stage_id);
    const nextStage = currentSetStages[idx + 1];
    if (!nextStage) return toast({ title: "Already on the last stage" });
    await setStage(nextStage.id);
  };

  const joinLiveRoom = async (examIdOverride?: string) => {
    const examId = examIdOverride || selectedExamId;
    if (!examId) return;
    const { data, error } = await supabase.functions.invoke("oral-exam-livekit-token", { body: { exam_id: examId } });
    if (error || data?.error) return toast({ title: "Could not join room", description: error?.message || data?.error, variant: "destructive" });
    setLkToken({ token: data.token, url: data.url });
    setJoinedLive(true);
  };

  const goLive = (examId: string) => {
    setSelectedExamId(examId);
    setTab("live");
    joinLiveRoom(examId);
  };

  useEffect(() => { setScores({}); }, [currentSlot?.id]);

  useEffect(() => {
    if (!currentSlot?.drawn_set_id) { setDrawnStages([]); return; }
    supabase.rpc("get_my_drawn_oral_stages" as any, { p_slot_id: currentSlot.id }).then(({ data }: any) => {
      setDrawnStages(data || []);
      setScores(prev => {
        const next = { ...prev };
        (data || []).forEach((st: any) => (st.questions || []).forEach((q: any) => {
          if (!next[q.id]) next[q.id] = { points: "", feedback: "" };
        }));
        return next;
      });
    });
  }, [currentSlot?.drawn_set_id, currentSlot?.id, session?.current_stage_id, JSON.stringify(currentSlot?.drawn_question_ids)]);

  const setScorePoints = (q: any, raw: string) => {
    let next = raw;
    if (raw !== "" && !isNaN(Number(raw))) {
      const clamped = Math.max(0, Math.min(Number(raw), Number(q.points) || 0));
      next = String(clamped);
    }
    setScores(prev => ({ ...prev, [q.id]: { ...prev[q.id], points: next } }));
  };

  const submitScore = async () => {
    if (!currentSlot) return;
    const unmarked = drawnQuestions.some((q: any) => {
      const v = scores[q.id]?.points;
      return v === undefined || v === "" || isNaN(Number(v));
    });
    if (unmarked) return toast({ title: "Award a mark first", description: "Enter points for every question before submitting.", variant: "destructive" });
    const outOfRange = drawnQuestions.some((q: any) => Number(scores[q.id]?.points) > Number(q.points));
    if (outOfRange) return toast({ title: "A score is too high", description: "One of the points entered is above that question's max — fix it before submitting.", variant: "destructive" });
    const answers = drawnQuestions.map((q: any) => ({
      question_id: q.id,
      points_awarded: Number(scores[q.id]?.points) || 0,
      feedback: scores[q.id]?.feedback || null,
    }));
    setSubmittingScore(true);
    const { error } = await supabase.rpc("submit_oral_score" as any, { p_slot_id: currentSlot.id, p_answers: answers, p_overall_feedback: overallFeedback || null });
    setSubmittingScore(false);
    if (error) return toast({ title: "Could not save score", description: error.message, variant: "destructive" });
    toast({ title: "Score saved to grading" });
    setOverallFeedback("");
    setDrawnStages([]);
    loadExamData();
  };

  if (loading) return <div style={{ padding: 40, textAlign: "center" }}><Loader2 className="animate-spin" style={{ color: G }} /></div>;

  const tabs: { id: Tab; label: string; icon: any }[] = [
    { id: "setup", label: "Exams", icon: Mic },
    { id: "manage", label: "Manage", icon: Settings },
    { id: "live", label: "Live Room", icon: Radio },
  ];
  const mainNavTabs = tabs.filter(t => t.id === "setup");

  if (tab === "live" && selectedExamId) {
    return (
      <div style={{ position: "fixed", inset: 0, height: "100dvh", width: "100vw", background: "#0a0a0a", overflow: "hidden", zIndex: 40 }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 20, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 14px", background: "linear-gradient(rgba(0,0,0,0.65), transparent)", pointerEvents: "none" }}>
          <button onClick={() => setMenuOpen(true)} style={{ pointerEvents: "auto", position: "relative", display: "flex", alignItems: "center", gap: 6, background: "rgba(255,255,255,0.16)", border: "none", borderRadius: 20, padding: "8px 14px", color: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", backdropFilter: "blur(6px)" }}>
            <Menu size={16} /> Control Room
            {waitingSlots.length > 0 && (
              <span style={{
                position: "absolute", top: -6, right: -6, display: "flex", alignItems: "center", justifyContent: "center",
                width: 20, height: 20, borderRadius: "50%", background: GOLD, color: "#064E3B",
                boxShadow: "0 0 0 2px rgba(0,0,0,0.5)", animation: "oral-star-pulse 1.5s infinite",
              }} title={`${waitingSlots.length} student${waitingSlots.length > 1 ? "s" : ""} waiting to be admitted`}>
                <Star size={11} fill="#064E3B" />
              </span>
            )}
          </button>
          <style>{`@keyframes oral-star-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.15); } }`}</style>
          {currentSlot && (
            <div style={{ pointerEvents: "auto", display: "flex", alignItems: "center", gap: 6, background: G, color: "#fff", borderRadius: 20, padding: "8px 14px", fontWeight: 800, fontSize: 12, whiteSpace: "nowrap" }}>
              <Hash size={13} /> #{currentSlot.queue_number ?? "—"} · {currentSlot.student_name}
            </div>
          )}
          <button onClick={() => { setJoinedLive(false); setTab("setup"); }} style={{ pointerEvents: "auto", display: "flex", alignItems: "center", gap: 6, background: "rgba(220,38,38,0.85)", border: "none", borderRadius: 20, padding: "8px 12px", color: "#fff", fontWeight: 700, fontSize: 12, cursor: "pointer" }}>
            <X size={14} /> Exit
          </button>
        </div>

        {!joinedLive ? (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <button onClick={() => joinLiveRoom()} style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: 14, padding: "16px 24px", fontWeight: 800, fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}>
              <Radio size={18} /> Start / Join Live Room
            </button>
          </div>
        ) : lkToken && (
          <div className="oral-exam-video-room" style={{ position: "absolute", inset: 0 }}>
            <LiveKitRoom serverUrl={lkToken.url} token={lkToken.token} connect video audio onDisconnected={() => setJoinedLive(false)} style={{ height: "100%" }}>
              <VideoConference />
              <RoomAudioRenderer />
              <OralRoomSettingsButton />
              <OralRoomRefBridge liveRoomRef={liveRoomRef} />
            </LiveKitRoom>
          </div>
        )}

        {menuOpen && (
          <div onClick={() => setMenuOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 300 }}>
            <div onClick={e => e.stopPropagation()} style={{ position: "absolute", top: 0, left: 0, bottom: 0, width: "min(340px, 88vw)", background: "#fff", boxShadow: "2px 0 16px rgba(0,0,0,0.2)", padding: 18, overflowY: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <h3 style={{ fontWeight: 800, fontSize: 16, color: G }}><Settings size={16} style={{ verticalAlign: -3 }} /> Control Room</h3>
                <button onClick={() => setMenuOpen(false)} style={{ background: "none", border: "none", cursor: "pointer" }}><X size={20} /></button>
              </div>

              <p style={{ fontSize: 11, fontWeight: 800, color: "#9ca3af", textTransform: "uppercase", marginBottom: 8 }}>Jump to</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 20 }}>
                {tabs.filter(t => t.id !== "live").map(t => (
                  <button key={t.id} onClick={() => { setTab(t.id); setMenuOpen(false); }} style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 10, border: "1px solid #e5e7eb", background: "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", textAlign: "left" }}>
                    <t.icon size={14} /> {t.label}
                  </button>
                ))}
              </div>

              <p style={{ fontSize: 11, fontWeight: 800, color: "#f59e0b", textTransform: "uppercase", marginBottom: 8 }}>Waiting ({waitingSlots.length})</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 20 }}>
                {waitingSlots.map(s => (
                  <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, padding: "8px 10px", borderRadius: 8, background: "#f9fafb" }}>
                    <span>{s.student_name}</span>
                    <button onClick={() => admit(s.id)} style={{ background: G, color: "#fff", border: "none", borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>Admit</button>
                  </div>
                ))}
                {waitingSlots.length === 0 && <p style={{ fontSize: 12, color: "#9ca3af" }}>No one waiting.</p>}
              </div>

              <p style={{ fontSize: 11, fontWeight: 800, color: "#8b5cf6", textTransform: "uppercase", marginBottom: 8 }}>Admitted ({admittedSlots.length})</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 20 }}>
                {admittedSlots.map(s => (
                  <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, padding: "8px 10px", borderRadius: 8, background: "#f9fafb" }}>
                    <span><b style={{ color: G }}>#{s.queue_number ?? "—"}</b> {s.student_name}</span>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button onClick={() => callIn(s.id)} disabled={!!currentSlot} style={{ background: G, color: "#fff", border: "none", borderRadius: 6, padding: "4px 10px", fontSize: 11, fontWeight: 700, cursor: currentSlot ? "not-allowed" : "pointer", opacity: currentSlot ? 0.5 : 1 }}>Call in</button>
                      <button onClick={() => noShow(s.id)} style={{ background: "none", border: "1px solid #e5e7eb", borderRadius: 6, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}><XCircle size={12} /></button>
                    </div>
                  </div>
                ))}
                {admittedSlots.length === 0 && <p style={{ fontSize: 12, color: "#9ca3af" }}>None admitted yet.</p>}
              </div>

              {currentSlot && currentSetStages.length > 0 && (
                <>
                  <p style={{ fontSize: 11, fontWeight: 800, color: "#9ca3af", textTransform: "uppercase", marginBottom: 8 }}>Stage</p>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 20 }}>
                    {currentSetStages.map((st: any) => (
                      <button key={st.id} onClick={() => setStage(st.id)} style={{
                        display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", borderRadius: 8,
                        border: `1.5px solid ${session?.current_stage_id === st.id ? "#dc2626" : "#e5e7eb"}`,
                        background: session?.current_stage_id === st.id ? "#fff5f5" : "#fff", fontWeight: 700, fontSize: 13, cursor: "pointer", textAlign: "left",
                      }}>
                        {st.title} {session?.current_stage_id === st.id && <CheckCircle2 size={13} color="#dc2626" />}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {currentSlot && (
                <>
                  <p style={{ fontSize: 11, fontWeight: 800, color: "#dc2626", textTransform: "uppercase", marginBottom: 8 }}>
                    On stage: #{currentSlot.queue_number ?? "—"} {currentSlot.student_name}
                    {selectedExam?.type === "test" && <span style={{ marginLeft: 6, color: "#9ca3af", fontWeight: 700 }}>· scored /30</span>}
                    {selectedExam?.type === "exam" && <span style={{ marginLeft: 6, color: "#9ca3af", fontWeight: 700 }}>· scored /70</span>}
                  </p>
                  <div style={{ background: "#fff5f5", border: "1.5px solid #fecaca", borderRadius: 10, padding: 10, marginBottom: 20 }}>
                    {!currentSlot.drawn_set_id ? (
                      <p style={{ fontSize: 12, color: "#6b7280" }}><Shuffle size={12} style={{ verticalAlign: -2 }} /> Waiting for the student to draw their question set…</p>
                    ) : drawnStages.length === 0 ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (() => {
                      const activeStage = drawnStages.find((st: any) => st.stage_id === session?.current_stage_id) || drawnStages[0];
                      const roundIdx = currentSetStages.findIndex((st: any) => st.id === activeStage?.stage_id);
                      return (
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                          {(currentSetStages.length > 0 || activeStage?.time_limit_seconds) && (
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              {currentSetStages.length > 0 && <p style={{ fontSize: 10, fontWeight: 800, color: "#9ca3af" }}>Round {roundIdx >= 0 ? roundIdx + 1 : 1} of {currentSetStages.length}</p>}
                              <StageCountdown startedAt={session?.current_stage_started_at} limitSeconds={activeStage?.time_limit_seconds} elapsedSeconds={session?.stage_elapsed_seconds} running={!!session?.stage_timer_running} />
                            </div>
                          )}
                          <div style={{ display: "flex", gap: 6 }}>
                            {session?.stage_timer_running ? (
                              <span style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 4, background: "#f0fdf4", color: G, border: `1.5px solid ${G}`, borderRadius: 8, padding: "7px 8px", fontWeight: 800, fontSize: 11.5 }}>
                                <Play size={12} /> Running
                              </span>
                            ) : (
                              <button onClick={startStageTimer} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 4, background: "#fff", color: G, border: `1.5px solid ${G}`, borderRadius: 8, padding: "7px 8px", fontWeight: 800, fontSize: 11.5, cursor: "pointer" }}>
                                <Play size={12} /> Start
                              </button>
                            )}
                            <button onClick={flashStop} title="Flash a full-screen Stop alert on the student's screen — does not pause the timer" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 4, background: "#fff", color: "#b45309", border: "1.5px solid #fcd34d", borderRadius: 8, padding: "7px 8px", fontWeight: 800, fontSize: 11.5, cursor: "pointer" }}>
                              <Square size={12} /> Stop
                            </button>
                            <button onClick={flashError} title="Flash a full-screen correction alert on the student's screen" style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 4, background: "#dc2626", color: "#fff", border: "none", borderRadius: 8, padding: "7px 8px", fontWeight: 800, fontSize: 11.5, cursor: "pointer" }}>
                              <AlertTriangle size={12} /> Error
                            </button>
                          </div>
                          {!(isLastOralStage && activeStageScored) && (
                            <>
                              {activeStage?.stage_title && <p style={{ fontSize: 11, fontWeight: 800, color: "#dc2626", marginBottom: 2, textTransform: "uppercase", letterSpacing: 0.5 }}>{activeStage.stage_title}{activeStage.stage_title_ar ? ` · ${activeStage.stage_title_ar}` : ""}</p>}
                              {(activeStage?.questions || []).map((q: any) => (
                                <div key={q.id} style={{ background: "#fff", borderRadius: 10, padding: 10, border: "1px solid #fecaca", marginBottom: 8 }}>
                                  <p style={{ fontSize: 12, fontWeight: 600, marginBottom: 2 }}>{q.question_text} <span style={{ color: "#9ca3af", fontWeight: 400 }}>(max {q.points} pts)</span></p>
                                  {q.question_text_ar && <p dir="rtl" style={{ fontSize: 14, fontFamily: "'Amiri', serif", color: "#374151", marginBottom: 6 }}>{q.question_text_ar}</p>}
                                  <div style={{ display: "flex", gap: 8 }}>
                                    <input type="number" placeholder="Points" max={q.points} min={0} value={scores[q.id]?.points || ""} onChange={e => setScorePoints(q, e.target.value)} style={{ width: 70, padding: 8, borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }} />
                                    <input placeholder="Feedback (optional)" value={scores[q.id]?.feedback || ""} onChange={e => setScores({ ...scores, [q.id]: { ...scores[q.id], feedback: e.target.value } })} style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }} />
                                  </div>
                                </div>
                              ))}
                              {(activeStage?.questions || []).length === 0 && <p style={{ fontSize: 12, color: "#9ca3af" }}>No question drawn for this stage.</p>}
                            </>
                          )}
                          {isLastOralStage ? (
                            activeStageScored ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                                <p style={{ fontSize: 11, fontWeight: 800, color: G, textTransform: "uppercase", letterSpacing: 0.5 }}>
                                  Review scores before submitting
                                </p>
                                {drawnStages.map((st: any) => (
                                  <div key={st.stage_id ?? "general"} style={{ background: "#fff", borderRadius: 10, padding: 10, border: "1px solid #e5e7eb" }}>
                                    {st.stage_title && (
                                      <p style={{ fontSize: 10, fontWeight: 800, color: "#9ca3af", textTransform: "uppercase", marginBottom: 6 }}>
                                        {st.stage_title}{st.stage_title_ar ? ` · ${st.stage_title_ar}` : ""}
                                      </p>
                                    )}
                                    {(st.questions || []).map((q: any) => (
                                      <div key={q.id} style={{ marginBottom: 8 }}>
                                        <p style={{ fontSize: 12, fontWeight: 600, marginBottom: 2 }}>{q.question_text} <span style={{ color: "#9ca3af", fontWeight: 400 }}>(max {q.points} pts)</span></p>
                                        <div style={{ display: "flex", gap: 8 }}>
                                          <input type="number" placeholder="Points" max={q.points} min={0} value={scores[q.id]?.points || ""} onChange={e => setScorePoints(q, e.target.value)} style={{ width: 70, padding: 8, borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }} />
                                          <input placeholder="Feedback (optional)" value={scores[q.id]?.feedback || ""} onChange={e => setScores({ ...scores, [q.id]: { ...scores[q.id], feedback: e.target.value } })} style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }} />
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ))}
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", background: "#f9fafb", borderRadius: 8, fontWeight: 800, fontSize: 13, color: G }}>
                                  <span>Total</span>
                                  <span>{reviewAwardedTotal} / {reviewMaxTotal}</span>
                                </div>
                                <input placeholder="Overall feedback (optional)" value={overallFeedback} onChange={e => setOverallFeedback(e.target.value)} style={{ padding: 10, borderRadius: 8, border: "1px solid #e5e7eb", fontSize: 12 }} />
                                <button onClick={submitScore} disabled={submittingScore || !allQuestionsScored} style={{
                                  color: "#fff", border: "none", borderRadius: 10, padding: "10px 16px", fontWeight: 800, fontSize: 13,
                                  background: !allQuestionsScored ? "#d1d5db" : G, cursor: !allQuestionsScored ? "not-allowed" : "pointer",
                                }}>
                                  {submittingScore ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} style={{ verticalAlign: -2 }} />}{" "}
                                  {!allQuestionsScored ? "Award marks to submit" : `Submit Score${currentSetStages.length > 1 ? " (all stages)" : ""}`}
                                </button>
                              </div>
                            ) : (
                              <p style={{ fontSize: 11, color: "#9ca3af" }}>Award this stage's mark to see the full review before submitting.</p>
                            )
                          ) : (
                            <p style={{ fontSize: 11, color: "#9ca3af" }}>Scores are kept as you go — tap <b>Next</b> below to move to the next stage. The final score is submitted once you reach the last stage.</p>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </>
              )}

              {!(currentSlot && isLastOralStage) && (
                <button onClick={() => { goNext(); }} disabled={!!currentSlot && !activeStageScored} style={{
                  width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, color: "#fff", border: "none",
                  borderRadius: 10, padding: "12px 14px", fontWeight: 800, fontSize: 14,
                  background: (currentSlot && !activeStageScored) ? "#d1d5db" : GOLD,
                  cursor: (currentSlot && !activeStageScored) ? "not-allowed" : "pointer",
                }}>
                  <SkipForward size={15} /> {currentSlot && !activeStageScored ? "Award a mark to continue" : "Next"}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div id="oral-exam-ui" className="oral-exam-ui" style={{ maxWidth: 880, margin: "0 auto", padding: 12, paddingBottom: 40, position: "relative", boxSizing: "border-box", width: "100%" }}>
      <style>{`
        #oral-exam-ui, #oral-exam-ui * { box-sizing: border-box; }
        @media (max-width: 640px) {
          #oral-exam-ui { padding: 8px 8px 28px !important; }
          #oral-exam-ui [style*="font-size"] { font-size: clamp(10px, 2.9vw, 13px) !important; }
          #oral-exam-ui h1, #oral-exam-ui h2, #oral-exam-ui h3 { font-size: 14px !important; line-height: 1.25 !important; }
          #oral-exam-ui p { line-height: 1.35 !important; }
          #oral-exam-ui input, #oral-exam-ui select, #oral-exam-ui textarea { max-width: 100%; min-width: 0; font-size: 13px !important; }
          #oral-exam-ui button { max-width: 100%; }
          #oral-exam-ui [style*="padding: 16px"] { padding: 10px !important; }
          #oral-exam-ui [style*="padding: 14px"] { padding: 9px !important; }
          #oral-exam-ui [style*="gap: 20px"] { gap: 10px !important; }
          #oral-exam-ui [style*="gap: 16px"] { gap: 10px !important; }
          #oral-exam-ui .oral-exam-card-row { flex-direction: column !important; align-items: stretch !important; }
          #oral-exam-ui .oral-exam-card-actions { display: grid !important; grid-template-columns: 1fr 1fr !important; }
          #oral-exam-ui .oral-exam-card-actions button { justify-content: center !important; padding: 8px 6px !important; }
        }
      `}</style>
      <h1 style={{ fontSize: 20, fontWeight: 800, color: G, marginBottom: 4 }}>{isAdminContext ? "Oral Exams — All Teachers" : "Oral Exams"}</h1>
      <p style={{ fontSize: 13, color: "#6b7280", marginBottom: 16 }}>{isAdminContext ? "Every teacher's oral exams — schedule, question sets, and the live viva room, all in one place." : "Schedule, question sets, and the live viva room."}</p>

      <div style={{ display: "flex", gap: 6, marginBottom: 16, overflowX: "auto" }}>
        {mainNavTabs.length > 1 && mainNavTabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} disabled={t.id !== "setup" && !selectedExamId} style={{
            display: "flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 20, border: "none",
            background: tab === t.id ? G : "#f3f4f6", color: tab === t.id ? "#fff" : "#374151", fontWeight: 700, fontSize: 13,
            cursor: (t.id !== "setup" && !selectedExamId) ? "not-allowed" : "pointer", opacity: (t.id !== "setup" && !selectedExamId) ? 0.5 : 1, whiteSpace: "nowrap",
          }}>
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      {tab === "setup" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: G }}>Your examinations</h2>
              <p style={{ margin: "3px 0 0", fontSize: 12, color: "#6b7280" }}>Open an examination to continue setting it up.</p>
            </div>
            <button onClick={() => setShowCreateForm(v => !v)} style={{ display: "flex", alignItems: "center", gap: 6, background: G, color: "#fff", border: "none", borderRadius: 10, padding: "10px 12px", fontWeight: 800, fontSize: 12, cursor: "pointer", whiteSpace: "nowrap" }}>
              <Plus size={15} /> New examination
            </button>
          </div>
          {exams.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {exams.map(e => (
                <div key={e.id} className="oral-exam-card-row" style={{ background: "#fff", border: `1px solid ${selectedExamId === e.id ? G : "#e5e7eb"}`, borderRadius: 14, padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontWeight: 800, fontSize: 15, color: G }}>{e.title}</span>
                      <span style={{ fontSize: 10, fontWeight: 800, color: GOLD, border: `1px solid ${GOLD}`, borderRadius: 20, padding: "1px 8px", textTransform: "uppercase" }}>
                        {e.type === "test" ? "Test · /30" : e.type === "exam" ? "Exam · /70" : e.type || "Exam"}
                      </span>
                      <span style={{
                        display: "flex", alignItems: "center", gap: 3, fontSize: 10, fontWeight: 800, textTransform: "uppercase",
                        color: e.is_published ? "#16a34a" : "#9ca3af", border: `1px solid ${e.is_published ? "#16a34a" : "#9ca3af"}`, borderRadius: 20, padding: "1px 8px",
                      }}>
                        {e.is_published ? <Eye size={10} /> : <EyeOff size={10} />} {e.is_published ? "Published" : "Draft"}
                      </span>
                      {isAdminContext && (
                        <span style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 10, fontWeight: 700, color: "#6b46c1", background: "#f5f3ff", borderRadius: 20, padding: "1px 8px" }}>
                          <UserCheck size={10} /> {creatorNames[e.created_by] || (e.created_by === user?.id ? "You" : "Unknown teacher")}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: "#6b7280" }}>
                      {subjects.find(s => s.id === e.subject_id)?.title || "No subject"}
                      {" · "}
                      {e.oral_assignment_mode === "individual" ? "Individually assigned" : e.oral_assignment_mode === "level" ? `Level: ${academicLevels.find(l => l.slug === e.level)?.name_en || e.level || "—"}` : "Open to all"}
                    </div>
                  </div>
                  <div className="oral-exam-card-actions" style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => { setSelectedExamId(e.id); setTab("manage"); }} style={{ display: "flex", alignItems: "center", gap: 6, background: "#f3f4f6", color: "#374151", border: "1px solid #e5e7eb", borderRadius: 10, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                      <Settings size={14} /> Manage
                    </button>
                    <button
                      onClick={() => e.is_published && goLive(e.id)}
                      disabled={!e.is_published}
                      title={e.is_published ? undefined : "Publish this exam from Manage (after its slots and questions are set up) before going live"}
                      style={{ display: "flex", alignItems: "center", gap: 6, background: e.is_published ? "#dc2626" : "#e5e7eb", color: e.is_published ? "#fff" : "#9ca3af", border: "none", borderRadius: 10, padding: "8px 14px", fontWeight: 800, fontSize: 13, cursor: e.is_published ? "pointer" : "not-allowed" }}
                    >
                      <Radio size={14} /> Go Live
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {showCreateForm && <div style={{ background: "#fff", border: "1px solid #d1fae5", borderRadius: 14, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 800, color: G, margin: 0 }}>New oral examination</h3>
                <p style={{ fontSize: 11, color: "#6b7280", margin: "3px 0 0" }}>Start with the essentials. You can set the timetable and questions next.</p>
              </div>
              <button onClick={() => setShowCreateForm(false)} aria-label="Close" style={{ border: 0, background: "transparent", color: "#6b7280", cursor: "pointer" }}><X size={18} /></button>
            </div>
            <input placeholder="Exam title (e.g. Tajweed Viva — Term 1)" value={newExam.title} onChange={e => setNewExam({ ...newExam, title: e.target.value })}
              style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #e5e7eb", marginBottom: 8, fontSize: 14 }} />
            <select value={newExam.subject_id} onChange={e => setNewExam({ ...newExam, subject_id: e.target.value })} style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #e5e7eb", marginBottom: 8, fontSize: 14 }}>
              <option value="">No subject</option>
              {subjects.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              {(["test", "exam"] as const).map(t => (
                <button key={t} type="button" onClick={() => setNewExam({ ...newExam, type: t })} style={{
                  flex: 1, padding: "10px 12px", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: 13,
                  border: `1.5px solid ${newExam.type === t ? G : "#e5e7eb"}`,
                  background: newExam.type === t ? "#ecfdf5" : "#fff", color: newExam.type === t ? G : "#374151",
                }}>
                  {t === "test" ? "Test (out of 30)" : "Exam (out of 70)"}
                </button>
              ))}
            </div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 700, color: "#6b7280", marginBottom: 5 }}>Passing score (%)</label>
            <input placeholder="50" type="number" min="0" max="100" value={newExam.passing_score} onChange={e => setNewExam({ ...newExam, passing_score: e.target.value })}
              style={{ width: "100%", padding: 10, borderRadius: 8, border: "1px solid #e5e7eb", marginBottom: 12, fontSize: 14 }} />
            <button onClick={createExam} style={{ width: "100%", background: G, color: "#fff", border: "none", borderRadius: 10, padding: "12px 16px", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>
              Create and continue <ChevronRight size={15} style={{ verticalAlign: -3 }} />
            </button>
          </div>}

          {exams.length === 0 && !showCreateForm && <p style={{ color: "#9ca3af", fontSize: 13, textAlign: "center" }}>No oral examinations yet. Tap New examination to get started.</p>}
        </div>
      )}

      {tab === "manage" && selectedExamId && (() => {
        const activeSlots = slots.filter(s => s.status !== "cancelled");
        const totalQuestions = sets.reduce((n: number, set: any) => n + (set.oral_question_set_items?.length || 0), 0);
        const hasSchedule = activeSlots.length > 0;
        const published = !!selectedExam?.is_published;
        const canPublish = published || (hasSchedule && hasAnyQuestion);
        const steps: Step[] = [
          { id: "slots", label: "Students", detail: hasSchedule ? `${activeSlots.length} slot${activeSlots.length > 1 ? "s" : ""}` : "None yet", done: hasSchedule },
          { id: "questions", label: "Questions", detail: totalQuestions ? `${totalQuestions} added` : "None yet", done: hasAnyQuestion },
          { id: "settings", label: "Publish", detail: published ? "Live to students" : "Draft", done: published },
        ];
        const stageSetId = topStageSetId || sets[0]?.id;
        const author = isAdminContext && selectedExam?.created_by && selectedExam.created_by !== user?.id
          ? ` · ${creatorNames[selectedExam.created_by] || "teacher"}` : "";

        return (
          <div className="space-y-3">
            <EditorHeader
              title={`${selectedExam?.title || "Oral exam"}${author}`}
              published={published}
              steps={steps}
              active={manageSubTab}
              onStep={setManageSubTab}
              onBack={() => setTab("setup")}
              onGoLive={() => goLive(selectedExamId)}
              canGoLive={examReadyForLive}
              hint={examReadyForLive ? "" : `To go live: ${examNotReadyReason?.toLowerCase()}.`}
            />

            {manageSubTab === "slots" && (<>
              <section className={`${card} space-y-3`}>
                <h2 className="m-0 font-bold text-[#064E3B]">Schedule students</h2>
                {selectedExam?.oral_assignment_mode !== "individual" && (
                  <div className="flex gap-2">
                    <button onClick={() => setSlotForm({ ...slotForm, mode: "allocated" })} className={choice(slotForm.mode === "allocated")}>Assign a student</button>
                    <button onClick={() => setSlotForm({ ...slotForm, mode: "open" })} className={choice(slotForm.mode === "open")}>Students book</button>
                  </div>
                )}
                {slotForm.mode === "allocated" && (
                  <select value={slotForm.student_id} onChange={e => setSlotForm({ ...slotForm, student_id: e.target.value })} aria-label="Student" className={field}>
                    <option value="">Select student…</option>
                    {students.map(s => <option key={s.user_id} value={s.user_id}>{s.full_name || s.email}</option>)}
                  </select>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-stone-500">Date
                    <input type="date" value={slotForm.date} onChange={e => setSlotForm({ ...slotForm, date: e.target.value })} className={field} />
                  </label>
                  <label className="text-xs text-stone-500">Time
                    <input type="time" value={slotForm.time} onChange={e => setSlotForm({ ...slotForm, time: e.target.value })} className={field} />
                  </label>
                  <label className="text-xs text-stone-500">Minutes each
                    <input type="number" placeholder="15" value={slotForm.duration} onChange={e => setSlotForm({ ...slotForm, duration: e.target.value })} className={field} />
                  </label>
                  {slotForm.mode === "open" && (
                    <label className="text-xs text-stone-500">Number of slots
                      <input type="number" placeholder="1" value={slotForm.count} onChange={e => setSlotForm({ ...slotForm, count: e.target.value })} className={field} />
                    </label>
                  )}
                </div>
                <button onClick={createSlots} className={`${primaryBtn} w-full`}><Plus size={15} /> Add to schedule</button>
              </section>

              {activeSlots.map(s => (
                <div key={s.id} className={`${card} flex items-center gap-3 py-3`}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold">{s.student_name || (s.student_id ? "Student" : "Open for booking")}</div>
                    <div className="text-xs text-stone-500">{fmtTime(s.start_at)}</div>
                  </div>
                  <span className="rounded-full px-2 py-1 text-[11px] font-bold capitalize text-white" style={{ background: STATUS_COLORS[s.status] }}>{s.status.replace("_", " ")}</span>
                  <button onClick={() => cancelSlot(s.id)} aria-label="Cancel slot" className="grid h-9 w-9 place-items-center rounded-lg text-red-600 hover:bg-red-50"><Trash2 size={15} /></button>
                </div>
              ))}
            </>)}

            {manageSubTab === "questions" && (<>
              <section className={`${card} space-y-3`}>
                <h2 className="m-0 font-bold text-[#064E3B]">{sets.length ? "Add a section" : "Create your question bank"}</h2>
                {sets.length === 0 ? (
                  <div className="flex gap-2">
                    <input value={newSetTitle} onChange={e => setNewSetTitle(e.target.value)} placeholder="e.g. Tajweed oral" className={field} />
                    <button onClick={createSet} className={primaryBtn}>Create</button>
                  </div>
                ) : (<>
                  {sets.length > 1 && (
                    <select value={stageSetId} onChange={e => setTopStageSetId(e.target.value)} aria-label="Question set" className={field}>
                      {sets.map((s: any) => <option key={s.id} value={s.id}>{s.title}</option>)}
                    </select>
                  )}
                  <div className="flex gap-2">
                    <input value={newStageTitle[stageSetId] || ""} onChange={e => setNewStageTitle({ ...newStageTitle, [stageSetId]: e.target.value })} placeholder="e.g. Recitation" className={field} />
                    <button onClick={() => addStage(stageSetId)} className={primaryBtn}><Plus size={15} /> Add</button>
                  </div>
                  <button onClick={() => setShowSeparateSet(v => !v)} className="text-xs font-bold text-stone-500 underline">
                    {showSeparateSet ? "Cancel" : "Add an alternate question set"}
                  </button>
                  {showSeparateSet && (
                    <div className="space-y-2">
                      <p className="m-0 text-xs text-stone-500">Each student gets one set at random.</p>
                      <div className="flex gap-2">
                        <input value={newSetTitle} onChange={e => setNewSetTitle(e.target.value)} placeholder="e.g. Set B" className={field} />
                        <button onClick={createSet} className={primaryBtn}>Create</button>
                      </div>
                    </div>
                  )}
                </>)}
              </section>

              {sets.map((set: any) => {
                const stages = [...(set.oral_question_set_stages || [])].sort((a: any, b: any) => a.sort_order - b.sort_order);
                const itemsByStage: Record<string, any[]> = {};
                (set.oral_question_set_items || []).forEach((it: any) => {
                  const k = it.stage_id || "none";
                  (itemsByStage[k] = itemsByStage[k] || []).push(it);
                });
                const loose = itemsByStage["none"] || [];
                const target = selectedExam?.type === "test" ? 30 : 70;
                const allocated = stages.reduce((n: number, st: any) => n + (Number(st.max_points) || 0), 0);
                const pending = pendingDraftsFor(set.id).length;
                const saving = !!savingSet[set.id];
                const draftProps = (key: string, stageId: string | null) => ({
                  newQ: newQ[key],
                  setNewQ: (v: any) => setNewQ({ ...newQ, [key]: v }),
                  onAdd: () => addQuestion(set.id, stageId),
                  onDeleteItem: deleteItem,
                });

                return (
                  <section key={set.id} className={`${card} space-y-3`}>
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="m-0 truncate font-bold text-[#064E3B]">{set.title}</h3>
                        {allocated > 0 && <p className="m-0 text-xs text-stone-500">{allocated} of {target} marks assigned</p>}
                      </div>
                      <button onClick={() => deleteSet(set.id)} aria-label="Delete question set" className="grid h-9 w-9 place-items-center rounded-lg text-red-600 hover:bg-red-50"><Trash2 size={15} /></button>
                    </div>

                    <details>
                      <summary className="flex min-h-9 cursor-pointer items-center gap-1.5 text-xs font-bold text-[#92702c]"><Wand2 size={13} /> Build whole set with AI</summary>
                      <AiGenerator
                        mode={aiMode[set.id] || "prompt"}
                        onMode={m => setAiMode({ ...aiMode, [set.id]: m })}
                        input={aiInput[set.id] || ""}
                        onInput={v => setAiInput({ ...aiInput, [set.id]: v })}
                        count={aiCount[set.id] || ""}
                        onCount={v => setAiCount({ ...aiCount, [set.id]: v })}
                        loading={!!aiLoading[set.id]}
                        onGenerate={() => generateAIQuestions(set.id)}
                      />
                    </details>

                    {stages.map((stage: any) => (
                      <StageBlock
                        key={stage.id}
                        {...draftProps(`${set.id}::${stage.id}`, stage.id)}
                        label={stage.title}
                        labelAr={stage.title_ar}
                        items={itemsByStage[stage.id] || []}
                        timeLimitSeconds={stage.time_limit_seconds}
                        maxPoints={stage.max_points}
                        onDeleteStage={() => deleteStage(stage.id)}
                        onSetTimeLimit={(v: string) => setStageTimeLimit(stage.id, v)}
                        onRename={(v: string) => renameStage(stage.id, v)}
                        onSetMaxPoints={(v: string) => setStageMaxPoints(stage.id, v)}
                        aiOpen={!!stageAiOpen[stage.id]}
                        onToggleAi={() => setStageAiOpen({ ...stageAiOpen, [stage.id]: !stageAiOpen[stage.id] })}
                        aiMode={stageAiMode[stage.id] || "prompt"}
                        onAiModeChange={(m: "prompt" | "paste") => setStageAiMode({ ...stageAiMode, [stage.id]: m })}
                        aiInput={stageAiInput[stage.id] || ""}
                        onAiInputChange={(v: string) => setStageAiInput({ ...stageAiInput, [stage.id]: v })}
                        aiCount={stageAiCount[stage.id] || ""}
                        onAiCountChange={(v: string) => setStageAiCount({ ...stageAiCount, [stage.id]: v })}
                        aiLoading={!!stageAiLoading[stage.id]}
                        onAiGenerate={() => generateAIQuestionsForStage(set.id, stage.id, (itemsByStage[stage.id] || []).length)}
                      />
                    ))}
                    {(loose.length > 0 || stages.length === 0) && (
                      <StageBlock {...draftProps(`${set.id}::none`, null)} label="General" items={loose} />
                    )}

                    {pending > 0 && (
                      <button onClick={() => saveSetQuestions(set.id)} disabled={saving} className={`${primaryBtn} w-full`}>
                        {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                        {saving ? "Saving…" : `Save ${pending} unsaved question${pending > 1 ? "s" : ""}`}
                      </button>
                    )}
                  </section>
                );
              })}
            </>)}

            {manageSubTab === "settings" && (
              <section className={`${card} space-y-4`}>
                <div>
                  <h2 className="m-0 font-bold text-[#064E3B]">{published ? "Published" : "Ready to publish?"}</h2>
                  <p className="m-0 mt-1 text-xs text-stone-500">
                    {published ? "Students can see this exam." : canPublish ? "Students can't see this exam yet." : "Add a time slot and a question first."}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="m-0 text-xs font-bold text-stone-700">Who can book open slots</p>
                  <div className="flex gap-2">
                    {([
                      { mode: "all" as const, label: "Everyone", icon: Users },
                      { mode: "level" as const, label: "One level", icon: GraduationCap },
                      { mode: "individual" as const, label: "Assigned only", icon: UserCheck },
                    ]).map(opt => (
                      <button key={opt.mode} onClick={() => setAssignmentMode(opt.mode, selectedExam?.level)} className={`${choice(selectedExam?.oral_assignment_mode === opt.mode)} flex-col py-2`}>
                        <opt.icon size={15} /> {opt.label}
                      </button>
                    ))}
                  </div>
                  {selectedExam?.oral_assignment_mode === "level" && (
                    <select value={selectedExam?.level || ""} onChange={e => setAssignmentMode("level", e.target.value)} aria-label="Level" className={field}>
                      <option value="">Select level…</option>
                      {academicLevels.map(l => <option key={l.slug} value={l.slug}>{l.name_en}</option>)}
                    </select>
                  )}
                </div>

                <button onClick={togglePublish} disabled={!canPublish} className={`${primaryBtn} w-full`}>
                  {published ? <><EyeOff size={15} /> Move to draft</> : <><Eye size={15} /> Publish exam</>}
                </button>
              </section>
            )}
          </div>
        );
      })()}

    </div>
  );
};

// Computed from a shared start time so teacher and student stay in sync.
// Manual start/stop only; it never auto-advances to the next stage.
const StageCountdown = ({ startedAt, limitSeconds, elapsedSeconds, running }: {
  startedAt: string | null | undefined; limitSeconds: number | null | undefined;
  elapsedSeconds?: number | null; running?: boolean;
}) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running || !startedAt || !limitSeconds) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running, startedAt, limitSeconds]);
  if (!limitSeconds) return null;
  const banked = elapsedSeconds || 0;
  const elapsed = running && startedAt ? banked + (now - new Date(startedAt).getTime()) / 1000 : banked;
  const remaining = Math.max(0, Math.ceil(limitSeconds - elapsed));
  const m = Math.floor(remaining / 60), s = remaining % 60;
  const expired = remaining === 0;
  const notStarted = !running && banked === 0;
  const stopped = !running && banked > 0 && !expired;
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 900, fontSize: 13,
      color: expired ? "#fff" : notStarted ? "#9ca3af" : stopped ? "#b45309" : remaining <= 10 ? "#dc2626" : "#374151",
      background: expired ? "#dc2626" : stopped ? "#fffbeb" : "transparent",
      padding: expired ? "3px 10px" : stopped ? "3px 8px" : 0, borderRadius: 20,
      animation: expired ? "pulse 1s infinite" : undefined,
    }}>
      {stopped ? <Pause size={13} /> : <Clock size={13} />} {m}:{String(s).padStart(2, "0")}
      {notStarted && <span style={{ fontWeight: 700, fontSize: 10, textTransform: "uppercase" }}>· not started</span>}
    </span>
  );
};

export default TeacherOralExams;
