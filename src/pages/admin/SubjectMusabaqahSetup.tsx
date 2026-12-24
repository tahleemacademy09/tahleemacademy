/*
  src/pages/admin/SubjectMusabaqahSetup.tsx
  ─────────────────────────────────────────────────────────────
  Pre-live setup for the General Subject Musabaqah. It REPLACES the old
  GeneralMusabaqahAdmin page and works exactly like the Qur'an setup:

    /musabaqah/general        → your subject competitions (list)
    /musabaqah/general/new    → 3-step wizard: When → Questions → Judging
    /musabaqah/general/:id    → pre-live checklist, ending in "Go live"

  "Go live" opens the SAME live room every competition uses
  (/musabaqah/general/:id/exam). Everything specific to subjects
  (the question bank parser, wrong-answer deduction) lives in
  src/lib/subjectMusabaqah.ts and is stored on the event itself.

  The full editor (stages, judges, results by hand) is still available at
  /musabaqah/general/:id/editor for anything not covered here.
*/
import QuickManage, { type QuickSection } from "@/components/musabaqah/QuickManage";
import { useCached, hasCached } from "@/lib/useCached";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight, BookOpen, CalendarClock, Check, ChevronRight, CircleAlert, FileText, GraduationCap, Gavel,
  Loader2, Plus, Settings2, Trash2, Trophy, UserCheck, Users, Mic, ClipboardPaste,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  MusabaqahShell, MusabaqahHeader, MusabaqahButton, MusabaqahEmpty, MusabaqahListItem,
  MusabaqahPill, MusabaqahNote, MusabaqahMeta, MusabaqahIconAction, ACCENT, MK_GOLD,
} from "@/components/musabaqah/MusabaqahKit";
import RegistrationsReview from "@/components/musabaqah/RegistrationsReview";
import RoundsCard from "@/components/musabaqah/RoundsCard";
import TournamentNextSteps from "@/components/musabaqah/TournamentNextSteps";
import TournamentBracket from "@/components/musabaqah/TournamentBracket";
import { DEFAULT_TOURNAMENT, fitToStages, validateTournament, readTournament, type TournamentSettings } from "@/lib/musabaqahTournament";
import {
  DEFAULT_SUBJECT_SETTINGS, STAGE_TYPE_LABEL, SUBJECT_OPTIONS, assignToStages, buildSubjectQuestionRows,
  parseQuestionBank, readSubjectSettings,
  type SubjectSettings, type SubjectStageType,
} from "@/lib/subjectMusabaqah";

const BLUE = ACCENT.subject;
const FIELD = "w-full rounded-xl border border-white/15 bg-white/[.06] px-3 py-2.5 text-sm text-white outline-none focus:border-[#60a5fa]/70";
const BANK_PLACEHOLDER = `Q: Who narrated the hadith "Actions are by intentions"?
Answer: Umar ibn al-Khattab

Q: How many pillars of Islam are there?
A) Three
B) Four
C) Five
D) Six
Answer: C

Wudu is invalid after sleeping lying down. (true/false)
Answer: True

Question | Short answer | marks`;

const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

const STATUS_PILL: Record<string, { label: string; tone: "draft" | "open" | "live" | "done" | "warn" }> = {
  draft: { label: "Setting up", tone: "draft" },
  registration_open: { label: "Registration open", tone: "open" },
  registration_closed: { label: "Registration closed", tone: "warn" },
  in_progress: { label: "Live", tone: "live" },
  paused: { label: "Paused", tone: "warn" },
  revealing: { label: "Revealing", tone: "live" },
  completed: { label: "Finished", tone: "done" },
  archived: { label: "Archived", tone: "draft" },
};

function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <label className="mb-1.5 block">
      <span className="block text-xs font-bold text-white/80">{children}</span>
      {hint && <span className="mt-0.5 block text-[11px] leading-snug text-white/45">{hint}</span>}
    </label>
  );
}

function Card({ children, title, icon, id }: { children: React.ReactNode; title?: string; icon?: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="mb-4 rounded-2xl border p-4" style={{ background: "rgba(15,40,70,.5)", borderColor: "rgba(96,165,250,.25)" }}>
      {title && (
        <h2 className="mb-3 flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wide text-white/85">
          <span style={{ color: BLUE }}>{icon}</span>{title}
        </h2>
      )}
      {children}
    </section>
  );
}

/** Live preview of what the question parser understood. */
function BankPreview({ text, stageCount }: { text: string; stageCount: number }) {
  const { questions, errors } = useMemo(() => parseQuestionBank(text), [text]);
  const where = useMemo(() => assignToStages(questions, Math.max(1, stageCount)), [questions, stageCount]);
  if (!text.trim()) return null;
  const perStage = Array.from({ length: Math.max(1, stageCount) }, (_, i) => where.filter(w => w === i).length);
  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-white/[.04] p-3 text-[12px] text-white/75">
      <p className="font-bold text-white">
        {questions.length} question{questions.length === 1 ? "" : "s"} understood
        {questions.length > 0 && <span className="font-normal text-white/55"> · {perStage.map((n, i) => `Stage ${i + 1}: ${n}`).join(" · ")}</span>}
      </p>
      {questions.length > 0 && (
        <p className="mt-1 text-white/45">
          {questions.filter(q => q.options && q.type === "mcq").length} multiple choice ·{" "}
          {questions.filter(q => q.type === "true_false").length} true/false ·{" "}
          {questions.filter(q => !q.answer).length} without an answer
        </p>
      )}
      {errors.length > 0 && (
        <ul className="mt-2 grid gap-1 text-[#fbbf24]">
          {errors.slice(0, 5).map((e, i) => <li key={i} className="flex items-start gap-1.5"><CircleAlert size={12} className="mt-0.5 shrink-0" />{e}</li>)}
          {errors.length > 5 && <li>…and {errors.length - 5} more.</li>}
        </ul>
      )}
    </div>
  );
}

function BankHelp() {
  return (
    <details className="mt-2 rounded-xl border border-white/10 bg-black/10 p-3 text-[11px] leading-relaxed text-white/60">
      <summary className="cursor-pointer text-xs font-bold text-white/80">How to write the questions</summary>
      <ul className="mt-2 grid gap-1">
        <li>One question per block — leave a <b className="text-white/80">blank line</b> between questions.</li>
        <li><b className="text-white/80">Q:</b> the question · <b className="text-white/80">Answer:</b> the expected answer (the judge sees it).</li>
        <li><b className="text-white/80">Multiple choice:</b> add lines <b className="text-white/80">A) … B) … C) …</b> and <b className="text-white/80">Answer: C</b>.</li>
        <li><b className="text-white/80">True/false:</b> end the question with <b className="text-white/80">(true/false)</b> and write <b className="text-white/80">Answer: True</b>.</li>
        <li>Optional lines: <b className="text-white/80">Marks: 5</b> · <b className="text-white/80">Difficulty: hard</b> · <b className="text-white/80">Source: Bukhari 1</b>.</li>
        <li>Quick style: <b className="text-white/80">Question | Answer | marks</b> on one line.</li>
        <li>Start a stage with a line like <b className="text-white/80"># Stage 2</b>, or leave it out and the questions are split evenly.</li>
        <li>Arabic questions are detected automatically.</li>
      </ul>
    </details>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   ROOT — picks the screen from the URL
   ═══════════════════════════════════════════════════════════════════════ */
export default function SubjectMusabaqahSetup({ view }: { view?: "registrations" } = {}) {
  const { id } = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const isStaff = hasRole("admin") || hasRole("teacher");

  // Students arrive here from the "Registration open" notification: send them to that competition.
  useEffect(() => {
    if (isStaff) return;
    if (!id) { navigate("/student/musabaqah/general", { replace: true }); return; }
    let off = false;
    supabase.from("general_musabaqah_events").select("subject").eq("id", id).maybeSingle().then(({ data }) => {
      if (!off) navigate(`/student/musabaqah/${/quran/i.test(data?.subject || "") ? "quran" : "general"}?event=${id}`, { replace: true });
    });
    return () => { off = true; };
  }, [isStaff, id, navigate]);
  if (!isStaff) return null;

  if (id && view === "registrations") {
    return (
      <RegistrationsReview eventId={id} accent={BLUE} kindLabel="General Subject Musābaqah" arabic="مراجعة التسجيلات"
        backPath={`/musabaqah/general/${id}`} backLabel="Competition" />
    );
  }
  if (id === "new") return <Wizard />;
  if (id) return <PreLive eventId={id} />;
  return <SubjectList />;
}

/* ═══════════════════════════════════════════════════════════════════════
   1. LIST
   ═══════════════════════════════════════════════════════════════════════ */
function SubjectList() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [events, setEvents] = useCached<any[] | null>("subject:list", null);
  const [pending, setPending] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    const [{ data, error }, regs] = await Promise.all([
      supabase.from("general_musabaqah_events")
        .select("id,title,subject,topic,status,start_time,competition_date,created_at")
        .not("subject", "ilike", "%quran%").order("created_at", { ascending: false }),
      supabase.from("general_musabaqah_registrations").select("event_id").eq("status", "pending"),
    ]);
    if (error) toast({ title: "Could not load competitions", description: error.message, variant: "destructive" });
    setEvents(data || []);
    const c: Record<string, number> = {};
    (regs.data || []).forEach((r: any) => { c[r.event_id] = (c[r.event_id] || 0) + 1; });
    setPending(c);
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (fresh && event && !tournamentDraft) setTournamentDraft(readTournament(event) || DEFAULT_TOURNAMENT(Math.max(1, stages.length))); }, [fresh, event, stages.length, tournamentDraft]);

  const remove = async (e: any) => {
    if (!window.confirm(`Delete “${e.title}”? This removes all its questions, registrations and results.`)) return;
    const { error } = await supabase.from("general_musabaqah_events").delete().eq("id", e.id);
    if (error) { toast({ title: "Delete failed", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Competition deleted" }); load();
  };

  return (
    <MusabaqahShell>
      <MusabaqahHeader title="General Subject Musābaqah" arabic="مسابقة المواد الشرعية" accent={BLUE}
        icon={<GraduationCap size={30} />} subtitle="Hadith, Fiqh, Tawheed, Nahw and every non-Qur’an subject."
        onBack={() => navigate("/admin/musabaqah")} backLabel="Al-Musābaqah" />

      <div className="mb-5 flex gap-2">
        <MusabaqahButton variant="primary" accent={BLUE} onClick={() => navigate("/musabaqah/general/new")}>
          <Plus size={17} /> New competition
        </MusabaqahButton>
      </div>

      {events === null ? (
        <div className="flex justify-center py-10"><Loader2 className="animate-spin" color={BLUE} /></div>
      ) : events.length === 0 ? (
        <MusabaqahEmpty title="No subject competitions yet" hint="Create one — paste your questions and you’re ready." />
      ) : events.map((e) => {
        const st = STATUS_PILL[e.status] || STATUS_PILL.draft;
        const waiting = pending[e.id] || 0;
        return (
          <MusabaqahListItem key={e.id} accent={BLUE} icon={<BookOpen size={22} />} title={e.title}
            pills={<>
              <MusabaqahPill label={st.label} tone={st.tone} />
              {waiting > 0 && <MusabaqahPill label={`${waiting} waiting`} tone="warn" />}
            </>}
            subtitle={[e.subject, e.topic].filter(Boolean).join(" · ") || "Subject"}
            meta={<>
              <MusabaqahMeta icon={<CalendarClock size={12} />}>
                {e.start_time ? new Date(e.start_time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "No start time"}
              </MusabaqahMeta>
            </>}
            onDelete={() => remove(e)} onClick={() => navigate(`/musabaqah/general/${e.id}`)} />
        );
      })}
    </MusabaqahShell>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   2. WIZARD  (When → Questions → Judging)
   ═══════════════════════════════════════════════════════════════════════ */
function Wizard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  const [title, setTitle] = useState("");
  const [subjectPick, setSubjectPick] = useState<string>("Hadith");
  const [subjectOther, setSubjectOther] = useState("");
  const [topic, setTopic] = useState("");
  const [startAt, setStartAt] = useState("");
  const [regOpens, setRegOpens] = useState("");
  const [regCloses, setRegCloses] = useState("");
  const [s, setS] = useState<SubjectSettings>({ ...DEFAULT_SUBJECT_SETTINGS, stages: DEFAULT_SUBJECT_SETTINGS.stages.map(x => ({ ...x })) });
  const [bank, setBank] = useState("");
  const [leaderboard, setLeaderboard] = useState(true);
  const [tour, setTour] = useState<TournamentSettings>(DEFAULT_TOURNAMENT(DEFAULT_SUBJECT_SETTINGS.stages.length));
  const tourFit = useMemo(() => fitToStages(tour, s.stages.length), [tour, s.stages.length]);

  const patch = (p: Partial<SubjectSettings>) => setS(prev => ({ ...prev, ...p }));
  const subject = (subjectPick === "Other" ? subjectOther : subjectPick).trim();

  const stepOneError = !title.trim() ? "Give the competition a name."
    : !subject ? "Choose or type the subject."
    : /quran|qur’an|قرآن|قران/i.test(subject) ? "Qur’an competitions have their own setup — go back to Al-Musābaqah and choose Qur’an."
    : null;
  const stepTwoError = s.stages.length === 0 ? "Add at least one stage."
    : s.stages.some(st => !st.name.trim()) ? "Every stage needs a name."
    : validateTournament(tourFit, s.stages.length);
  const error = step === 0 ? stepOneError : step === 1 ? stepTwoError : null;

  const create = async () => {
    if (!user) return;
    setBusy(true);
    let eventId: string | null = null;
    try {
      const parsed = parseQuestionBank(bank);
      setProgress("Creating the competition…");
      const stageSeconds = s.seconds_per_question + 120;
      const { data: ev, error: evErr } = await supabase.from("general_musabaqah_events").insert({
        title: title.trim(), subject, topic: topic.trim() || null,
        description: null, instructions: null,
        start_time: fromLocalInput(startAt), competition_date: startAt ? startAt.slice(0, 10) : null,
        registration_opens_at: fromLocalInput(regOpens), registration_closes_at: fromLocalInput(regCloses),
        timezone: "Africa/Lagos", status: "draft",
        num_questions_per_student: s.stages.length,
        question_selection_method: "hybrid", marks_per_question: s.marks_per_question,
        question_time_seconds: s.seconds_per_question,
        max_exam_time_seconds: Math.max(900, s.stages.length * stageSeconds),
        num_judges: 1, judge_scoring_system: "single", judges_can_modify_marks: true,
        randomize_questions: true, allow_question_repeat: false, max_attempts: 1,
        connection_loss_pauses_timer: true, results_visibility: "private", leaderboard_enabled: leaderboard,
        category_targets: { subject: s, tournament: tourFit },
        created_by: user.id,
      } as any).select("id").single();
      if (evErr || !ev) throw new Error(evErr?.message || "Could not create the competition");
      eventId = ev.id;

      setProgress("Adding stages…");
      const { data: stages, error: stErr } = await supabase.from("general_musabaqah_stages").insert(
        s.stages.map((st, i) => ({
          event_id: eventId!, name: st.name.trim(), categories: ["comprehension"], difficulty: "medium",
          question_count: 0, stage_order: i, time_limit_seconds: stageSeconds,
        })),
      ).select("id,stage_order");
      if (stErr || !stages) throw new Error(stErr?.message || "Could not create the stages");
      const byOrder = [...stages].sort((a, b) => a.stage_order - b.stage_order);

      if (parsed.questions.length) {
        setProgress("Saving the questions…");
        const rows = buildSubjectQuestionRows({
          eventId: eventId!, items: parsed.questions, stageIds: byOrder.map(x => x.id),
          stageTypes: s.stages.map(x => x.type), marks: s.marks_per_question,
        });
        const { error: qErr } = await supabase.from("general_musabaqah_questions").insert(rows);
        if (qErr) throw new Error(qErr.message);
        await Promise.all(byOrder.map(stage => supabase.from("general_musabaqah_stages").update({
          question_count: rows.filter(r => r.stage_id === stage.id).length,
        }).eq("id", stage.id)));
      }

      setProgress("Adding you as the judge…");
      const meta = (user.user_metadata as any) || {};
      await supabase.from("general_musabaqah_judges").insert({
        event_id: eventId, user_id: user.id, judge_name: meta.full_name || user.email || "Lead judge",
        judge_role: "lead", categories_assigned: [], weight: 1, can_finalize: true,
      });

      toast({ title: "Competition created", description: parsed.questions.length ? `${parsed.questions.length} questions saved. Now finish the pre-live checklist.` : "Add your questions on the next screen." });
      navigate(`/musabaqah/general/${eventId}`, { replace: true });
    } catch (e: any) {
      if (eventId) await supabase.from("general_musabaqah_events").delete().eq("id", eventId); // no half-built competitions
      toast({ title: "Could not create the competition", description: e?.message || "Check your connection and try again.", variant: "destructive" });
      setBusy(false); setProgress("");
    }
  };

  const STEPS = ["When", "Questions", "Judging"];
  const parsedCount = useMemo(() => parseQuestionBank(bank).questions.length, [bank]);

  return (
    <MusabaqahShell>
      <MusabaqahHeader title="New subject competition" arabic="مسابقة جديدة" accent={BLUE} icon={<GraduationCap size={30} />}
        onBack={() => navigate("/musabaqah/general")} backLabel="Subject competitions" />

      <ol className="mb-5 flex items-center justify-center gap-2">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-black"
              style={{ background: i <= step ? BLUE : "rgba(255,255,255,.1)", color: i <= step ? "#06131f" : "rgba(255,255,255,.55)" }}>
              {i < step ? <Check size={14} /> : i + 1}
            </span>
            <span className={`text-xs font-bold ${i === step ? "text-white" : "text-white/45"}`}>{label}</span>
            {i < STEPS.length - 1 && <span className="h-px w-5 bg-white/20" />}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card title="When & what" icon={<CalendarClock size={15} />}>
          <div className="grid gap-4">
            <div>
              <Label>Competition name</Label>
              <input className={FIELD} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Arba‘in Nawawi Quiz — Ramadan 1448" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Subject</Label>
                <select className={FIELD} value={subjectPick} onChange={e => setSubjectPick(e.target.value)}>
                  {SUBJECT_OPTIONS.map(o => <option key={o} value={o} style={{ color: "#000" }}>{o}</option>)}
                </select>
              </div>
              <div>
                <Label hint="Optional">Topic</Label>
                <input className={FIELD} value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Hadiths 1–20" />
              </div>
            </div>
            {subjectPick === "Other" && (
              <div><Label>Subject name</Label><input className={FIELD} value={subjectOther} onChange={e => setSubjectOther(e.target.value)} placeholder="e.g. Mawaris" /></div>
            )}
            <div>
              <Label hint="Students see a countdown to this time. You can still start earlier or later.">Start time (optional)</Label>
              <input type="datetime-local" className={FIELD} value={startAt} onChange={e => setStartAt(e.target.value)} />
            </div>
            <div>
              <Label hint="Students can begin registering from this time.">Registration opens (optional)</Label>
              <input type="datetime-local" className={FIELD} value={regOpens} onChange={e => setRegOpens(e.target.value)} />
            </div>
            <div>
              <Label hint="Leave empty to close registration yourself.">Registration closes (optional)</Label>
              <input type="datetime-local" className={FIELD} value={regCloses} onChange={e => setRegCloses(e.target.value)} />
            </div>
          </div>
        </Card>
      )}

      {step === 1 && (
        <>
          <Card title="Stages" icon={<Trophy size={15} />}>
            <p className="mb-3 text-[11px] leading-relaxed text-white/50">
              Every contestant goes through each stage in order. In each stage they pick one numbered question and answer it.
            </p>
            <div className="grid gap-2">
              {s.stages.map((st, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-black text-white/80">{i + 1}</span>
                  <input className={FIELD} value={st.name} onChange={e => patch({ stages: s.stages.map((x, k) => k === i ? { ...x, name: e.target.value } : x) })} placeholder="Stage name" />
                  <select className={`${FIELD} max-w-[9.5rem]`} value={st.type}
                    onChange={e => patch({ stages: s.stages.map((x, k) => k === i ? { ...x, type: e.target.value as SubjectStageType } : x) })}>
                    {(Object.keys(STAGE_TYPE_LABEL) as SubjectStageType[]).map(k => <option key={k} value={k} style={{ color: "#000" }}>{STAGE_TYPE_LABEL[k].title}</option>)}
                  </select>
                  <button type="button" aria-label="Remove stage" disabled={s.stages.length <= 1}
                    onClick={() => patch({ stages: s.stages.filter((_, k) => k !== i) })}
                    className="rounded-lg p-2.5 text-white/50 hover:bg-white/10 disabled:opacity-30"><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
            {s.stages.length < 8 && (
              <button type="button" onClick={() => patch({ stages: [...s.stages, { name: `Round ${s.stages.length + 1}`, type: "short_answer" }] })}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold" style={{ color: BLUE }}>
                <Plus size={14} /> Add a stage
              </button>
            )}
          </Card>

          <RoundsCard value={tourFit} stageCount={s.stages.length} onChange={setTour} accent={BLUE} />

          <Card title="Questions" icon={<ClipboardPaste size={15} />}>
            <p className="mb-2 text-[11px] leading-relaxed text-white/50">
              Type or paste the questions for this competition. They belong to this competition only — you can add more later.
            </p>
            <textarea className={`${FIELD} min-h-[220px] font-mono text-[13px] leading-relaxed`} dir="auto" value={bank}
              onChange={e => setBank(e.target.value)} placeholder={BANK_PLACEHOLDER} spellCheck={false} />
            <BankPreview text={bank} stageCount={s.stages.length} />
            <BankHelp />
          </Card>

          <Card title="Numbers" icon={<Settings2 size={15} />}>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Marks per question</Label>
                <input type="number" min={1} className={FIELD} value={s.marks_per_question} onChange={e => patch({ marks_per_question: Math.max(1, Number(e.target.value) || 1) })} /></div>
              <div><Label>Seconds per question</Label>
                <input type="number" min={15} step={5} className={FIELD} value={s.seconds_per_question} onChange={e => patch({ seconds_per_question: Math.max(15, Number(e.target.value) || 15) })} /></div>
            </div>
          </Card>
        </>
      )}

      {step === 2 && (
        <>
          <Card title="Wrong answers" icon={<Gavel size={15} />}>
            <p className="mb-3 text-[11px] leading-relaxed text-white/50">
              During the live, the judge taps <b className="text-white/80">Mistake</b> for each wrong answer. The room then suggests a score; the judge can always change it.
            </p>
            <div className="max-w-[10rem]">
              <Label hint="Marks lost each time (0 = none)">Wrong answer −</Label>
              <input type="number" min={0} className={FIELD} value={s.wrong_penalty} onChange={e => patch({ wrong_penalty: Math.max(0, Number(e.target.value) || 0) })} />
            </div>
          </Card>
          <Card title="Results" icon={<Trophy size={15} />}>
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span><span className="block text-sm font-bold text-white">Show a leaderboard</span>
                <span className="block text-[11px] text-white/45">Contestants see the ranking when you reveal results.</span></span>
              <input type="checkbox" checked={leaderboard} onChange={e => setLeaderboard(e.target.checked)} className="h-5 w-5 accent-[#60a5fa]" />
            </label>
          </Card>
          <Card title="Summary">
            <ul className="grid gap-1.5 text-[13px] text-white/75">
              <li><b className="text-white">{title || "—"}</b> · {subject || "—"}{topic.trim() ? ` · ${topic.trim()}` : ""}</li>
              <li>{s.stages.length} stage{s.stages.length === 1 ? "" : "s"} · {parsedCount} question{parsedCount === 1 ? "" : "s"} ready</li>
              <li>{s.marks_per_question} marks per question · {s.seconds_per_question}s to answer · Wrong −{s.wrong_penalty}</li>
            </ul>
          </Card>
        </>
      )}

      {error && (
        <p className="mb-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold" style={{ borderColor: "#fbbf2455", background: "#fbbf2410", color: "#fbbf24" }}>
          <CircleAlert size={14} /> {error}
        </p>
      )}

      <div className="flex gap-2">
        {step > 0 && <MusabaqahButton variant="secondary" accent={BLUE} grow={false} disabled={busy} onClick={() => setStep(step - 1)}>Back</MusabaqahButton>}
        {step < 2 ? (
          <MusabaqahButton variant="primary" accent={BLUE} disabled={!!error} onClick={() => setStep(step + 1)}>Next <ArrowRight size={16} /></MusabaqahButton>
        ) : (
          <MusabaqahButton variant="primary" accent={BLUE} disabled={busy} onClick={create}>
            {busy ? <><Loader2 size={16} className="animate-spin" /> {progress || "Working…"}</> : <>Create competition <Check size={16} /></>}
          </MusabaqahButton>
        )}
      </div>
    </MusabaqahShell>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   3. PRE-LIVE CHECKLIST
   ═══════════════════════════════════════════════════════════════════════ */
function PreLive({ eventId }: { eventId: string }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [event, setEvent] = useCached<any>(`subject:ev:${eventId}`, null);
  const [fresh, setFresh] = useState(false);
  const [stages, setStages] = useCached<{ id: string; name: string; stage_order: number }[]>(`subject:stages:${eventId}`, []);
  const [perStage, setPerStage] = useCached<Record<string, number>>(`subject:per:${eventId}`, {});
  const [counts, setCounts] = useCached(`subject:counts:${eventId}`, { questions: 0, pending: 0, admitted: 0, judges: 0 });
  const [loading, setLoading] = useState(() => !hasCached(`subject:ev:${eventId}`));
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ startAt: string; regOpens: string; regCloses: string; seconds: number; wrong: number } | null>(null);
  const [addText, setAddText] = useState("");
  const [stageDrafts, setStageDrafts] = useState<Record<string, string>>({});
  const [manageSection, setManageSection] = useState<QuickSection | null>(null);
  const [tournamentDraft, setTournamentDraft] = useState<TournamentSettings | null>(null);

  const load = useCallback(async () => {
    const [{ data: ev }, qs, st, pend, adm, j] = await Promise.all([
      supabase.from("general_musabaqah_events").select("*").eq("id", eventId).maybeSingle(),
      supabase.from("general_musabaqah_questions").select("id,stage_id").eq("event_id", eventId).eq("status", "approved"),
      supabase.from("general_musabaqah_stages").select("id,name,stage_order").eq("event_id", eventId).order("stage_order"),
      supabase.from("general_musabaqah_registrations").select("id", { count: "exact", head: true }).eq("event_id", eventId).in("status", ["pending", "waitlisted"]),
      supabase.from("general_musabaqah_participants").select("id", { count: "exact", head: true }).eq("event_id", eventId),
      supabase.from("general_musabaqah_judges").select("id", { count: "exact", head: true }).eq("event_id", eventId),
    ]);
    const per: Record<string, number> = {};
    (qs.data || []).forEach((q: any) => { if (q.stage_id) per[q.stage_id] = (per[q.stage_id] || 0) + 1; });
    setEvent(ev); setStages((st.data as any) || []); setPerStage(per);
    setCounts({ questions: qs.data?.length || 0, pending: pend.count || 0, admitted: adm.count || 0, judges: j.count || 0 });
    setLoading(false);
    setFresh(true);
  }, [eventId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`subject-prelive-${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_registrations", filter: `event_id=eq.${eventId}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_participants", filter: `event_id=eq.${eventId}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [eventId, load]);

  // Older general events have no "subject" settings — fall back to what the event row holds.
  const settings: SubjectSettings | null = useMemo(() => {
    if (!event) return null;
    return readSubjectSettings(event) || {
      ...DEFAULT_SUBJECT_SETTINGS,
      marks_per_question: Number(event.marks_per_question) || DEFAULT_SUBJECT_SETTINGS.marks_per_question,
      seconds_per_question: Number(event.question_time_seconds) || DEFAULT_SUBJECT_SETTINGS.seconds_per_question,
    };
  }, [event]);

  useEffect(() => {
    if (fresh && event && settings && !edit) {
      setEdit({
        startAt: toLocalInput(event.start_time), regOpens: toLocalInput(event.registration_opens_at),
        regCloses: toLocalInput(event.registration_closes_at), seconds: settings.seconds_per_question, wrong: settings.wrong_penalty,
      });
    }
  }, [fresh, event, settings, edit]);

  if (loading) return <MusabaqahShell><div className="flex justify-center py-20"><Loader2 className="animate-spin" color={BLUE} /></div></MusabaqahShell>;
  if (!event) return (
    <MusabaqahShell><MusabaqahEmpty title="Competition not found">
      <MusabaqahButton variant="secondary" accent={BLUE} grow={false} onClick={() => navigate("/musabaqah/general")}>Back to list</MusabaqahButton>
    </MusabaqahEmpty></MusabaqahShell>
  );
  // A Qur'an event opened through a subject link belongs in the Qur'an setup.
  if (/quran/i.test(String(event.subject || ""))) { navigate(`/musabaqah/quran/${eventId}`, { replace: true }); return null; }

  const st = STATUS_PILL[event.status] || STATUS_PILL.draft;
  const isLive = ["in_progress", "paused", "revealing"].includes(event.status);
  const isDone = ["completed", "archived"].includes(event.status);
  const regOpen = event.status === "registration_open";
  const tournament = tournamentDraft || readTournament(event) || DEFAULT_TOURNAMENT(Math.max(1, stages.length));

  const setStatus = async (status: string, note: string) => {
    setBusy("status");
    const { error } = await supabase.from("general_musabaqah_events").update({ status }).eq("id", eventId);
    setBusy(null);
    if (error) { toast({ title: "Could not update", description: error.message, variant: "destructive" }); return; }
    toast({ title: note }); load();
  };

  const saveSettings = async () => {
    if (!edit || !settings) return;
    setBusy("save");
    const next: SubjectSettings = { ...settings, seconds_per_question: edit.seconds, wrong_penalty: edit.wrong };
    const { error } = await supabase.from("general_musabaqah_events").update({
      start_time: fromLocalInput(edit.startAt), competition_date: edit.startAt ? edit.startAt.slice(0, 10) : null,
      registration_opens_at: fromLocalInput(edit.regOpens), registration_closes_at: fromLocalInput(edit.regCloses),
      question_time_seconds: edit.seconds,
      category_targets: { ...(event.category_targets || {}), subject: next },
    }).eq("id", eventId);
    setBusy(null);
    if (error) { toast({ title: "Could not save", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Settings saved" }); setFresh(false); setEdit(null); load();
  };

  const saveTournament = async () => {
    if (!tournamentDraft) return;
    const validation = validateTournament(tournamentDraft, Math.max(1, stages.length));
    if (validation) { toast({ title: "Check tournament rounds", description: validation, variant: "destructive" }); return; }
    setBusy("tournament");
    const { error } = await supabase.from("general_musabaqah_events").update({
      category_targets: { ...(event.category_targets || {}), tournament: tournamentDraft },
    }).eq("id", eventId);
    setBusy(null);
    if (error) { toast({ title: "Could not save tournament", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Tournament structure saved" }); load();
  };

  const admitAll = async () => {
    const { data: pend } = await supabase.from("general_musabaqah_registrations").select("id").eq("event_id", eventId).in("status", ["pending", "waitlisted"]);
    if (!pend?.length) return;
    if (!window.confirm(`Admit all ${pend.length} registered student(s)?`)) return;
    setBusy("admit");
    let failed = 0;
    for (const r of pend) {
      const { error } = await supabase.rpc("admit_general_musabaqah_registration", { p_registration_id: r.id });
      if (error) failed += 1;
    }
    setBusy(null);
    toast({ title: failed ? `Admitted ${pend.length - failed}, ${failed} failed` : `Admitted ${pend.length} student(s)`, variant: failed ? "destructive" : undefined });
    load();
  };

  const addStage = async () => {
    if (!settings || stages.length >= 8) return;
    setBusy("stage");
    const name = "Stage " + (stages.length + 1);
    const { data, error } = await supabase.from("general_musabaqah_stages").insert({
      event_id: eventId, name, categories: ["comprehension"], difficulty: "medium",
      question_count: 0, stage_order: stages.length,
      time_limit_seconds: settings.seconds_per_question + 120,
    }).select("id,name,stage_order").single();
    if (error || !data) {
      setBusy(null); toast({ title: "Could not add stage", description: error?.message, variant: "destructive" }); return;
    }
    const nextSettings = { ...settings, stages: [...settings.stages, { name, type: "short_answer" as const }] };
    const { error: saveError } = await supabase.from("general_musabaqah_events").update({
      category_targets: { ...(event.category_targets || {}), subject: nextSettings },
    }).eq("id", eventId);
    if (saveError) { setBusy(null); toast({ title: "Stage created but settings need refreshing", description: saveError.message, variant: "destructive" }); load(); return; }
    setStages([...stages, data]);
    setTournamentDraft(current => current ? { ...current, rounds: current.rounds.map((round, i) => i === current.rounds.length - 1 ? { ...round, stage_count: round.stage_count + 1 } : round) } : current);
    setBusy(null); toast({ title: "Stage added" }); load();
  };

  const changeStageType = async (stageOrder: number, type: SubjectStageType) => {
    if (!settings) return;
    const nextSettings = { ...settings, stages: settings.stages.map((stage, i) => i === stageOrder ? { ...stage, type } : stage) };
    const { error } = await supabase.from("general_musabaqah_events").update({
      category_targets: { ...(event.category_targets || {}), subject: nextSettings },
    }).eq("id", eventId);
    if (error) { toast({ title: "Could not update stage type", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Stage question type updated" }); load();
  };

  const renameStage = async (stageId: string, name: string) => {
    const clean = name.trim(); if (!clean) return;
    const stage = stages.find(x => x.id === stageId); if (!stage || stage.name === clean) return;
    const { error } = await supabase.from("general_musabaqah_stages").update({ name: clean }).eq("id", stageId);
    if (error) { toast({ title: "Could not rename stage", description: error.message, variant: "destructive" }); return; }
    const nextSettings = { ...settings!, stages: settings!.stages.map((x, i) => i === stage.stage_order ? { ...x, name: clean } : x) };
    const { error: saveError } = await supabase.from("general_musabaqah_events").update({
      category_targets: { ...(event.category_targets || {}), subject: nextSettings },
    }).eq("id", eventId);
    if (saveError) toast({ title: "Stage renamed; type settings could not sync", description: saveError.message, variant: "destructive" });
    load();
  };

  const addQuestionsToStage = async (stage: { id: string; name: string; stage_order: number }) => {
    const text = stageDrafts[stage.id] || "";
    const parsed = parseQuestionBank(text);
    if (!parsed.questions.length) { toast({ title: "No questions found", description: parsed.errors[0] || "Add at least one question for " + stage.name, variant: "destructive" }); return; }
    setBusy("stage-questions-" + stage.id);
    const items = parsed.questions.map(q => ({ ...q, stage: stage.stage_order + 1 }));
    const rows = buildSubjectQuestionRows({
      eventId, items, stageIds: stages.map(x => x.id),
      stageTypes: stages.map((_, i) => settings?.stages[i]?.type || "short_answer"),
      marks: settings?.marks_per_question || 10,
    });
    const stageRows = rows.filter(row => row.stage_id === stage.id);
    const { error } = await supabase.from("general_musabaqah_questions").insert(stageRows);
    if (error) { setBusy(null); toast({ title: "Could not add stage questions", description: error.message, variant: "destructive" }); return; }
    await supabase.from("general_musabaqah_stages").update({ question_count: (perStage[stage.id] || 0) + stageRows.length }).eq("id", stage.id);
    setStageDrafts(current => ({ ...current, [stage.id]: "" }));
    setBusy(null); toast({ title: stageRows.length + " question(s) added to " + stage.name }); load();
  };

  const syncStageCounts = async () => {
    const { data } = await supabase.from("general_musabaqah_questions").select("stage_id").eq("event_id", eventId);
    const per: Record<string, number> = {};
    (data || []).forEach((q: any) => { if (q.stage_id) per[q.stage_id] = (per[q.stage_id] || 0) + 1; });
    await Promise.all(stages.map(s => supabase.from("general_musabaqah_stages").update({ question_count: per[s.id] || 0 }).eq("id", s.id)));
  };

  const addQuestions = async (replace: boolean) => {
    if (!settings) return;
    if (!stages.length) { toast({ title: "This competition has no stages", description: "Add a stage in the full editor first.", variant: "destructive" }); return; }
    const parsed = parseQuestionBank(addText);
    if (!parsed.questions.length) { toast({ title: "No questions found", description: parsed.errors[0] || "Write at least one question.", variant: "destructive" }); return; }
    if (replace && !window.confirm(`Replace every existing question with these ${parsed.questions.length}?`)) return;
    setBusy("questions");
    try {
      if (replace) {
        const { error: dErr } = await supabase.from("general_musabaqah_questions").delete().eq("event_id", eventId);
        if (dErr) throw new Error(dErr.message);
      }
      const rows = buildSubjectQuestionRows({
        eventId, items: parsed.questions, stageIds: stages.map(x => x.id),
        stageTypes: stages.map((_, i) => settings.stages[i]?.type || "short_answer"), marks: settings.marks_per_question,
      });
      const { error } = await supabase.from("general_musabaqah_questions").insert(rows);
      if (error) throw new Error(error.message);
      await syncStageCounts();
      setAddText("");
      toast({ title: `${rows.length} question${rows.length === 1 ? "" : "s"} ${replace ? "saved" : "added"}`, description: parsed.errors.length ? `${parsed.errors.length} line(s) skipped.` : undefined });
    } catch (e: any) {
      toast({ title: "Could not save the questions", description: e?.message || "Check your connection.", variant: "destructive" });
    }
    setBusy(null); load();
  };

  const goLive = async () => {
    if (!isLive) {
      const { error } = await supabase.from("general_musabaqah_events").update({ status: "in_progress" }).eq("id", eventId);
      if (error) { toast({ title: "Could not start", description: error.message, variant: "destructive" }); return; }
    }
    navigate(`/musabaqah/general/${eventId}/exam`);
  };

  const checks = [
    { ok: counts.questions > 0, label: "Questions ready", detail: `${counts.questions} approved question${counts.questions === 1 ? "" : "s"}` },
    { ok: counts.judges > 0, label: "Judge assigned", detail: `${counts.judges} judge${counts.judges === 1 ? "" : "s"}` },
    { ok: counts.admitted > 0, label: "Contestants admitted", detail: `${counts.admitted} admitted${counts.pending ? ` · ${counts.pending} waiting for approval` : ""}` },
  ];
  const ready = checks.every(c => c.ok);
  const addParsed = useMemo(() => parseQuestionBank(addText).questions.length, [addText]);

  return (
    <MusabaqahShell>
      <MusabaqahHeader title={event.title} arabic="قبل البث المباشر" accent={BLUE} icon={<GraduationCap size={30} />}
        subtitle={[event.subject, event.topic].filter(Boolean).join(" · ")}
        onBack={() => navigate("/musabaqah/general")} backLabel="Subject competitions" />
      <div className="-mt-3 mb-5 flex justify-center"><MusabaqahPill label={st.label} tone={st.tone} /></div>

      {isDone ? (
        <Card>
          <p className="mb-3 text-sm text-white/70">This competition has finished.</p>
          <div className="flex gap-2">
            <MusabaqahButton variant="primary" accent={BLUE} onClick={() => navigate(`/student/musabaqah/general/${eventId}/leaderboard`)}><Trophy size={16} /> Leaderboard</MusabaqahButton>
            <MusabaqahButton variant="secondary" accent={BLUE} onClick={() => navigate(`/musabaqah/general/${eventId}/editor?tab=results`)}>Results</MusabaqahButton>
          </div>
        </Card>
      ) : (
        <>
          {/* 1 · readiness */}
          <Card title="Ready to go live?" icon={<Check size={15} />}>
            <ul className="mb-4 grid gap-2">
              {checks.map((c, index) => {
                const key: QuickSection = index === 0 ? "questions" : index === 1 ? "judges" : "reciters";
                return (
                  <li key={c.label}>
                    <button type="button" onClick={() => setManageSection(manageSection === key ? null : key)}
                      aria-expanded={manageSection === key}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/10"
                      style={{ background: "rgba(255,255,255,.05)" }}>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                        style={{ background: c.ok ? BLUE : "rgba(251,191,36,.18)", color: c.ok ? "#06131f" : "#fbbf24" }}>
                        {c.ok ? <Check size={14} /> : <CircleAlert size={14} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-bold text-white">{c.label}</span>
                        <span className="block text-[11px] text-white/50">{c.detail}</span>
                      </span>
                      <span className="flex items-center gap-1 text-[10px] font-bold text-sky-300"><span className="hidden sm:inline">Manage</span><ChevronRight size={15} className={manageSection === key ? "rotate-90" : ""} /></span>
                    </button>
                    {manageSection === key && <QuickManage eventId={eventId} section={key} isLive={isLive} onChange={load} />}
                  </li>
                );
              })}
            </ul>
            <MusabaqahButton variant="primary" accent={BLUE} disabled={!ready && !isLive} onClick={goLive}>
              <Mic size={17} /> {isLive ? "Return to the live room" : "Go live"} <ChevronRight size={16} />
            </MusabaqahButton>
            {!ready && !isLive && <p className="mt-2 text-center text-[11px] text-white/45">Finish the items above to unlock Go live.</p>}
            {!isLive && ready && <p className="mt-2 text-center text-[11px] text-white/45">Admitted contestants are taken into the live room automatically.</p>}
          </Card>

          <Card title="Tournament rounds" icon={<Trophy size={15} />}>
            <p className="mb-3 text-[11px] text-white/55">Set your preliminary, semi-final and final rounds here. This remains editable after creating the competition.</p>
            <RoundsCard value={tournament} stageCount={Math.max(1, stages.length)} onChange={setTournamentDraft} accent={BLUE} />
            <MusabaqahButton variant="primary" accent={BLUE} disabled={busy === "tournament" || !tournamentDraft} onClick={saveTournament}>
              {busy === "tournament" ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save tournament rounds
            </MusabaqahButton>
          </Card>
          <TournamentBracket tournament={tournament} accent={BLUE} />
          <TournamentNextSteps tournament={tournament} accent={BLUE} questions={counts.questions} judges={counts.judges} contestants={counts.admitted} registrationOpen={regOpen} />

          {/* 2 · questions (peculiar to this competition) */}
          {!isLive && (
            <Card title="Questions" icon={<FileText size={15} />}>
              <div className="mb-3 rounded-xl border border-white/10 bg-black/10 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">Manage stages</span>
                  <span className="text-[10px] text-white/45">{stages.length}/8</span>
                </div>
                <div className="grid gap-2">
                  {stages.map((stage, index) => (
                    <div key={stage.id} className="flex items-center gap-2 rounded-lg bg-white/[.05] p-2">
                      <span className="w-5 text-[10px] font-black text-white/45">{index + 1}.</span>
                      <input aria-label={`Stage ${index + 1} name`} defaultValue={stage.name}
                        onBlur={e => renameStage(stage.id, e.target.value)}
                        className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/20 px-2 py-2 text-xs text-white" />
                      <select aria-label={`Stage ${index + 1} question type`} value={settings?.stages[index]?.type || "short_answer"}
                        onChange={e => changeStageType(index, e.target.value as SubjectStageType)}
                        className="max-w-[112px] rounded-md border border-white/10 bg-[#10271d] px-2 py-2 text-[10px] text-white">
                        {Object.entries(STAGE_TYPE_LABEL).map(([type, meta]) => <option key={type} value={type}>{meta.title}</option>)}
                      </select>
                      <span className="whitespace-nowrap text-[10px] text-white/55">{perStage[stage.id] || 0} Q</span>
                    </div>
                  ))}
                </div>
                {stages.length < 8 && <button type="button" disabled={busy === "stage"} onClick={addStage}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold" style={{ color: BLUE }}>
                  {busy === "stage" ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Add stage
                </button>}
                <p className="mt-2 text-[10px] leading-relaxed text-white/45">Give each stage a name, then assign questions in the box below using a heading such as # Stage 1, # Stage 2, etc. Existing questions remain in their current stages.</p>
              </div>
              <div className="mb-4 grid gap-3">
                <div>
                  <p className="text-xs font-extrabold text-white">Questions for each stage</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-white/45">Each box saves only to its own stage. You can add questions to one stage without changing the others.</p>
                </div>
                {stages.map(stage => (
                  <div key={stage.id} className="rounded-xl border border-white/10 bg-black/10 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{stage.name}</span>
                      <span className="text-[10px] text-white/45">{perStage[stage.id] || 0} saved</span>
                    </div>
                    <textarea dir="auto" rows={4} className={`${FIELD} min-h-[100px] font-mono text-[12px] leading-relaxed`}
                      value={stageDrafts[stage.id] || ""} onChange={e => setStageDrafts(current => ({ ...current, [stage.id]: e.target.value }))}
                      placeholder={"Q: Write a question for " + stage.name + "\\nAnswer: Expected answer\\n\\nQ: Another question\\nAnswer: Answer"} spellCheck={false} />
                    <div className="mt-2 flex justify-end">
                      <MusabaqahButton variant="primary" accent={BLUE} grow={false} disabled={busy === "stage-questions-" + stage.id || !(stageDrafts[stage.id] || "").trim()}
                        onClick={() => addQuestionsToStage(stage)}>
                        {busy === "stage-questions-" + stage.id ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add to {stage.name}
                      </MusabaqahButton>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mb-2 border-t border-white/10 pt-3">
                <p className="text-xs font-bold text-white/75">Or bulk-add questions to several stages</p>
              </div>
              <Label hint="Use # Stage 1, # Stage 2, etc. to control exactly where each question belongs.">Bulk question bank</Label>
              <textarea className={`${FIELD} min-h-[160px] font-mono text-[13px] leading-relaxed`} dir="auto" value={addText}
                onChange={e => setAddText(e.target.value)} placeholder={BANK_PLACEHOLDER} spellCheck={false} />
              <BankPreview text={addText} stageCount={Math.max(1, stages.length)} />
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <MusabaqahButton variant="primary" accent={BLUE} disabled={busy === "questions" || addParsed === 0} onClick={() => addQuestions(false)}>
                  {busy === "questions" ? <Loader2 size={15} className="animate-spin" /> : <Plus size={16} />} Add {addParsed || ""} question{addParsed === 1 ? "" : "s"}
                </MusabaqahButton>
                <MusabaqahButton variant="secondary" accent={BLUE} disabled={busy === "questions" || addParsed === 0} onClick={() => addQuestions(true)}>
                  Replace all questions
                </MusabaqahButton>
              </div>
              <BankHelp />
            </Card>
          )}

          {/* 3 · registration */}
          {!isLive && (
            <Card title="Registration" icon={<Users size={15} />}>
              <p className="mb-3 text-[13px] text-white/70">
                {regOpen ? "Students can register now from the General Subject Musābaqah page." : "Students cannot see this competition until you open registration."}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {regOpen
                  ? <MusabaqahButton variant="secondary" accent={BLUE} disabled={busy === "status"} onClick={() => setStatus("registration_closed", "Registration closed")}>Close registration</MusabaqahButton>
                  : <MusabaqahButton variant="primary" accent={BLUE} disabled={busy === "status"} onClick={() => setStatus("registration_open", "Registration is open")}>Open registration</MusabaqahButton>}
                <MusabaqahButton variant="secondary" accent={BLUE} disabled={counts.pending === 0 || busy === "admit"} onClick={admitAll}>
                  {busy === "admit" ? <Loader2 size={15} className="animate-spin" /> : <UserCheck size={16} />} Admit all ({counts.pending})
                </MusabaqahButton>
              </div>
              <button type="button" onClick={() => navigate(`/musabaqah/general/${eventId}/registrations`)} className="mt-3 text-xs font-bold" style={{ color: BLUE }}>
                Review registrations one by one →
              </button>
            </Card>
          )}

          {/* 4 · settings */}
          {settings && edit && !isLive && (
            <Card id="prelive-settings" title="Settings" icon={<Settings2 size={15} />}>
              <div className="grid gap-3">
                <div><Label>Start time</Label><input type="datetime-local" className={FIELD} value={edit.startAt} onChange={e => setEdit({ ...edit, startAt: e.target.value })} /></div>
                <div><Label>Registration opens</Label><input type="datetime-local" className={FIELD} value={edit.regOpens} onChange={e => setEdit({ ...edit, regOpens: e.target.value })} /></div>
                <div><Label>Registration closes</Label><input type="datetime-local" className={FIELD} value={edit.regCloses} onChange={e => setEdit({ ...edit, regCloses: e.target.value })} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>Seconds per question</Label><input type="number" min={15} step={5} className={FIELD} value={edit.seconds} onChange={e => setEdit({ ...edit, seconds: Math.max(15, Number(e.target.value) || 15) })} /></div>
                  <div><Label>Wrong answer −</Label><input type="number" min={0} className={FIELD} value={edit.wrong} onChange={e => setEdit({ ...edit, wrong: Math.max(0, Number(e.target.value) || 0) })} /></div>
                </div>
                <MusabaqahButton variant="primary" accent={BLUE} disabled={busy === "save"} onClick={saveSettings}>Save settings</MusabaqahButton>
              </div>
            </Card>
          )}

          <MusabaqahNote icon={<Gavel size={14} className="mt-0.5 shrink-0" style={{ color: MK_GOLD }} />}>
            Manage questions and judges directly from the checklist above. These controls stay in the simple pre-live setup.
          </MusabaqahNote>
        </>
      )}
    </MusabaqahShell>
  );
}
