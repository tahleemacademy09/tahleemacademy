/*
  src/pages/admin/QuranMusabaqahSetup.tsx
  ─────────────────────────────────────────────────────────────
  Pre-live setup for the Qur'an Musabaqah. ONE page, three screens:

    /musabaqah/quran        → your Qur'an competitions (list)
    /musabaqah/quran/new    → 3-step wizard: When → What to recite → Judging
    /musabaqah/quran/:id    → pre-live checklist, ending in "Go live"

  "Go live" opens the SAME live room every subject uses
  (/musabaqah/general/:id/exam). Everything specific to the Qur'an
  (verse questions, minor/major mistake deductions) lives in
  src/lib/quranMusabaqah.ts and is stored on the event itself.
*/
import QuickManage, { type QuickSection } from "@/components/musabaqah/QuickManage";
import { useCached, hasCached } from "@/lib/useCached";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight, BookOpen, CalendarClock, Check, ChevronRight, CircleAlert, Gavel, Loader2,
  Mic, Plus, RefreshCw, Settings2, Trash2, Trophy, UserCheck, Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import RegistrationsReview from "@/components/musabaqah/RegistrationsReview";
import RoundsCard from "@/components/musabaqah/RoundsCard";
import TournamentNextSteps from "@/components/musabaqah/TournamentNextSteps";
import TournamentBracket from "@/components/musabaqah/TournamentBracket";
import { DEFAULT_TOURNAMENT, fitToStages, validateTournament, readTournament, type TournamentSettings } from "@/lib/musabaqahTournament";
import {
  MusabaqahShell, MusabaqahHeader, MusabaqahButton, MusabaqahEmpty, MusabaqahListItem,
  MusabaqahPill, MusabaqahNote, MusabaqahMeta, ACCENT, MK_GOLD,
} from "@/components/musabaqah/MusabaqahKit";
import {
  DEFAULT_QURAN_SETTINGS, QURAN_SUBJECT, STAGE_TYPE_LABEL, buildQuranQuestionRows,
  buildTajweedQuestionRows, describeScope, fetchQuranPool, readQuranSettings,
  type QuranSettings, type QuranStageType,
} from "@/lib/quranMusabaqah";

const GREEN = ACCENT.quran;

const SURAH_AYAH_COUNTS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
const FIELD = "w-full rounded-xl border border-white/15 bg-white/[.06] px-3 py-2.5 text-sm text-white outline-none focus:border-[#4ade80]/70";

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
    <section id={id} className="mb-4 rounded-2xl border p-4" style={{ background: "rgba(22,61,40,.55)", borderColor: "rgba(74,222,128,.22)" }}>
      {title && (
        <h2 className="mb-3 flex items-center gap-2 text-[13px] font-extrabold uppercase tracking-wide text-white/85">
          <span style={{ color: GREEN }}>{icon}</span>{title}
        </h2>
      )}
      {children}
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   ROOT — picks the screen from the URL
   ═══════════════════════════════════════════════════════════════════════ */
export default function QuranMusabaqahSetup({ view }: { view?: "registrations" } = {}) {
  const { id } = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const isStaff = hasRole("admin") || hasRole("teacher");

  useEffect(() => { if (!isStaff) navigate("/student/musabaqah/quran", { replace: true }); }, [isStaff, navigate]);
  if (!isStaff) return null;

  if (id && view === "registrations") {
    return (
      <RegistrationsReview eventId={id} accent={GREEN} kindLabel="Qur’an Musābaqah" arabic="مراجعة التسجيلات"
        backPath={`/musabaqah/quran/${id}`} backLabel="Qur’an competition" />
    );
  }
  if (id === "new") return <Wizard />;
  if (id) return <PreLive eventId={id} />;
  return <QuranList />;
}

/* ═══════════════════════════════════════════════════════════════════════
   1. LIST
   ═══════════════════════════════════════════════════════════════════════ */
function QuranList() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [events, setEvents] = useCached<any[] | null>("quran:list", null);

  const remove = async (e: any) => {
    if (!window.confirm(`Delete “${e.title}”? This removes its questions, registrations and results.`)) return;
    const { error } = await supabase.from("general_musabaqah_events").delete().eq("id", e.id);
    if (error) { toast({ title: "Delete failed", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Competition deleted" });
    setEvents((current) => (current || []).filter((item) => item.id !== e.id));
  };

  useEffect(() => {
    supabase.from("general_musabaqah_events")
      .select("id,title,status,start_time,competition_date,category_targets,created_at")
      .ilike("subject", "%quran%").order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) toast({ title: "Could not load competitions", description: error.message, variant: "destructive" });
        setEvents(data || []);
      });
  }, [toast]);

  return (
    <MusabaqahShell>
      <MusabaqahHeader title="Qur’an Musābaqah" arabic="مسابقة القرآن الكريم" accent={GREEN}
        icon={<Mic size={30} />} subtitle="Set a competition up in three short steps, then go live."
        onBack={() => navigate("/admin/musabaqah")} backLabel="Al-Musābaqah" />

      <div className="mb-5 flex gap-2">
        <MusabaqahButton variant="primary" accent={GREEN} onClick={() => navigate("/musabaqah/quran/new")}>
          <Plus size={17} /> New competition
        </MusabaqahButton>
      </div>

      {events === null ? (
        <div className="flex justify-center py-10"><Loader2 className="animate-spin" color={GREEN} /></div>
      ) : events.length === 0 ? (
        <MusabaqahEmpty title="No Qur’an competitions yet" hint="Create one — it takes about two minutes." />
      ) : events.map((e) => {
        const st = STATUS_PILL[e.status] || STATUS_PILL.draft;
        const qs = readQuranSettings(e);
        return (
          <MusabaqahListItem key={e.id} accent={GREEN} icon={<BookOpen size={22} />} title={e.title}
            pills={<MusabaqahPill label={st.label} tone={st.tone} />}
            subtitle={qs ? describeScope(qs.scope) : "Qur’an"}
            meta={<>
              <MusabaqahMeta icon={<CalendarClock size={12} />}>
                {e.start_time ? new Date(e.start_time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "No start time"}
              </MusabaqahMeta>
              {qs && <MusabaqahMeta icon={<Trophy size={12} />}>{qs.stage_types.length} stages</MusabaqahMeta>}
            </>}
            onDelete={() => remove(e)} onClick={() => navigate(`/musabaqah/quran/${e.id}`)} />
        );
      })}
    </MusabaqahShell>
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   2. WIZARD  (When → What to recite → Judging)
   ═══════════════════════════════════════════════════════════════════════ */
function Wizard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  const [title, setTitle] = useState("");
  const [startAt, setStartAt] = useState("");
  const [regOpens, setRegOpens] = useState("");
  const [regCloses, setRegCloses] = useState("");
  const [s, setS] = useState<QuranSettings>({ ...DEFAULT_QURAN_SETTINGS, tajweed_questions: [] });
  const [pagesInput, setPagesInput] = useState("");
  const [scopeTab, setScopeTab] = useState<"juz" | "hizb" | "surah" | "pages">("juz");
  const [leaderboard, setLeaderboard] = useState(true);
  const [tour, setTour] = useState<TournamentSettings>(DEFAULT_TOURNAMENT(DEFAULT_QURAN_SETTINGS.stage_types.length));
  const tourFit = useMemo(() => fitToStages(tour, s.stage_types.length), [tour, s.stage_types.length]);

  const patch = (p: Partial<QuranSettings>) => setS((prev) => ({ ...prev, ...p }));
  const hasTajweed = s.stage_types.includes("tajweed");

  const stepOneError = !title.trim() ? "Give the competition a name." : null;
  const stepTwoError = (() => {
    const scope = s.scope;
    if (!scope.juz.length && !scope.pages.length && !scope.hizbs.length && !scope.ranges.length) return "Choose at least one Juz, page, Hizb or Surah range.";
    if (scope.juz.some(n => n < 1 || n > 30) || scope.pages.some(n => n < 1 || n > 604) || scope.hizbs.some(n => n < 1 || n > 60)) return "Check the Juz, page and Hizb numbers.";
    if (scope.ranges.some(r => r.surah < 1 || r.surah > 114 || r.from < 1 || r.to < r.from)) return "Check each Surah and ayah range.";
    if (s.stage_types.length === 0) return "Add at least one stage.";
    return validateTournament(tourFit, s.stage_types.length);
  })();
  const error = step === 0 ? stepOneError : step === 1 ? stepTwoError : null;

  const create = async () => {
    if (!user) return;
    setBusy(true);
    let eventId: string | null = null;
    try {
      setProgress("Loading the verses…");
      const pool = await fetchQuranPool(s.scope, s.stage_types.includes("tajweed"));
      const settings: QuranSettings = { ...s, tajweed_questions: [] };

      setProgress("Creating the competition…");
      const stageSeconds = s.seconds_per_question + 120;
      const { data: ev, error: evErr } = await supabase.from("general_musabaqah_events").insert({
        title: title.trim(), subject: QURAN_SUBJECT, topic: describeScope(s.scope),
        description: null, instructions: null,
        start_time: fromLocalInput(startAt), competition_date: startAt ? startAt.slice(0, 10) : null,
        registration_opens_at: fromLocalInput(regOpens),
        registration_closes_at: fromLocalInput(regCloses),
        timezone: "Africa/Lagos", status: "draft",
        num_questions_per_student: s.stage_types.length,
        question_selection_method: "hybrid", marks_per_question: s.marks_per_question,
        question_time_seconds: s.seconds_per_question,
        max_exam_time_seconds: Math.max(900, s.stage_types.length * stageSeconds),
        num_judges: 1, judge_scoring_system: "single", judges_can_modify_marks: true,
        randomize_questions: true, allow_question_repeat: false, max_attempts: 1,
        connection_loss_pauses_timer: true, results_visibility: "private", leaderboard_enabled: leaderboard,
        category_targets: { quran: settings, tournament: tourFit },
        created_by: user.id,
      } as any).select("id").single();
      if (evErr || !ev) throw new Error(evErr?.message || "Could not create the competition");
      eventId = ev.id;

      setProgress("Adding stages…");
      const stageRows = s.stage_types.map((t, i) => ({
        event_id: eventId!, name: `Stage ${i + 1} — ${STAGE_TYPE_LABEL[t].title}`, categories: ["memorization"],
        difficulty: "medium", question_count: s.tiles_per_stage,
        stage_order: i, time_limit_seconds: stageSeconds,
      }));
      const { data: stages, error: stErr } = await supabase.from("general_musabaqah_stages").insert(stageRows).select("id,stage_order");
      if (stErr || !stages) throw new Error(stErr?.message || "Could not create the stages");
      const byOrder = [...stages].sort((a, b) => a.stage_order - b.stage_order);

      setProgress("Writing the questions…");
      const used = new Set<string>();
      const tajweedUsed = new Set<string>();
      const rows: any[] = [];
      let short = 0;
      s.stage_types.forEach((t, i) => {
        const stageId = byOrder[i].id;
        if (t === "tajweed") {
          const generated = buildTajweedQuestionRows({ eventId: eventId!, stageId, pool, marks: s.marks_per_question, tiles: s.tiles_per_stage, used: tajweedUsed });
          if (generated.length < s.tiles_per_stage) short += 1;
          rows.push(...generated);
        } else {
          const r = buildQuranQuestionRows({ eventId: eventId!, stageId, type: t, pool, tiles: s.tiles_per_stage, marks: s.marks_per_question, used });
          if (r.length < s.tiles_per_stage) short += 1;
          rows.push(...r);
        }
      });
      await Promise.all(byOrder.map(stage => supabase.from("general_musabaqah_stages").update({
        question_count: rows.filter(row => row.stage_id === stage.id).length,
      }).eq("id", stage.id)));
      if (rows.length) {
        const { error: qErr } = await supabase.from("general_musabaqah_questions").insert(rows);
        if (qErr) throw new Error(qErr.message);
      }

      setProgress("Adding you as the judge…");
      const meta = (user.user_metadata as any) || {};
      await supabase.from("general_musabaqah_judges").insert({
        event_id: eventId, user_id: user.id, judge_name: meta.full_name || user.email || "Lead judge",
        judge_role: "lead", categories_assigned: [], weight: 1, can_finalize: true,
      });

      if (short > 0) toast({ title: "Some stages have fewer questions", description: "The chosen verses are too few for every stage. Widen the scope or lower the numbers per stage." });
      toast({ title: "Competition created", description: "Now finish the pre-live checklist." });
      navigate(`/musabaqah/quran/${eventId}`, { replace: true });
    } catch (e: any) {
      // Do not leave a half-built competition behind.
      if (eventId) await supabase.from("general_musabaqah_events").delete().eq("id", eventId);
      toast({ title: "Could not create the competition", description: e?.message || "Check your connection and try again.", variant: "destructive" });
      setBusy(false); setProgress("");
    }
  };

  const STEPS = ["When", "What to recite", "Judging"];

  return (
    <MusabaqahShell>
      <MusabaqahHeader title="New Qur’an competition" arabic="مسابقة جديدة" accent={GREEN} icon={<Mic size={30} />}
        onBack={() => navigate("/musabaqah/quran")} backLabel="Qur’an competitions" />

      {/* step indicator */}
      <ol className="mb-5 flex items-center justify-center gap-2">
        {STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-black"
              style={{ background: i <= step ? GREEN : "rgba(255,255,255,.1)", color: i <= step ? "#0f2d1f" : "rgba(255,255,255,.55)" }}>
              {i < step ? <Check size={14} /> : i + 1}
            </span>
            <span className={`text-xs font-bold ${i === step ? "text-white" : "text-white/45"}`}>{label}</span>
            {i < STEPS.length - 1 && <span className="h-px w-5 bg-white/20" />}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Card title="When" icon={<CalendarClock size={15} />}>
          <div className="grid gap-4">
            <div>
              <Label>Competition name</Label>
              <input className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Juz ‘Amma Recitation — Ramadan 1448" />
            </div>
            <div>
              <Label hint="Students see a countdown to this time. You can still start earlier or later.">Start time (optional)</Label>
              <input type="datetime-local" className={FIELD} value={startAt} onChange={(e) => setStartAt(e.target.value)} />
            </div>
            <div>
              <Label hint="Students can begin registering from this time.">Registration opens (optional)</Label>
              <input type="datetime-local" className={FIELD} value={regOpens} onChange={(e) => setRegOpens(e.target.value)} />
            </div>
            <div>
              <Label hint="Leave empty to close registration yourself.">Registration closes (optional)</Label>
              <input type="datetime-local" className={FIELD} value={regCloses} onChange={(e) => setRegCloses(e.target.value)} />
            </div>
          </div>
        </Card>
      )}

      {step === 1 && (
        <>
          <Card title="What to recite" icon={<BookOpen size={15} />}>
            <p className="mb-3 text-[11px] text-white/50">Choose any combination of Juz, Hizb, Surah and Mushaf pages. Only pages use manual range entry. Overlapping selections are automatically deduplicated.</p>
            <div className="mb-4 flex w-full gap-1 overflow-x-auto rounded-xl border border-white/10 bg-black/15 p-1">
              {([
                ["juz", "Juz"],
                ["hizb", "Hizb"],
                ["surah", "Surah"],
                ["pages", "Pages"],
              ] as const).map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={scopeTab === key}
                  onClick={() => setScopeTab(key)}
                  className="min-w-0 flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-extrabold transition-colors"
                  style={{ background: scopeTab === key ? GREEN : "transparent", color: scopeTab === key ? "#0f2d1f" : "rgba(255,255,255,.65)" }}>
                  {label}
                </button>
              ))}
            </div>

            {scopeTab === "juz" && <>
              <Label>Choose Juz (1–30)</Label>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10">
                {Array.from({ length: 30 }, (_, i) => i + 1).map(n => { const on=s.scope.juz.includes(n); return <button key={n} type="button" aria-pressed={on} onClick={()=>patch({scope:{...s.scope,juz:on?s.scope.juz.filter(x=>x!==n):[...s.scope.juz,n]}})} className="rounded-lg py-2 text-xs font-extrabold" style={{background:on?GREEN:"rgba(255,255,255,.07)",color:on?"#0f2d1f":"rgba(255,255,255,.7)"}}>{n}</button>; })}
              </div>
              <p className="mt-2 text-[11px] text-white/45">{s.scope.juz.length} selected</p>
            </>}

            {scopeTab === "hizb" && <>
              <Label>Choose Hizb (1–60)</Label>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10">
                {Array.from({ length: 60 }, (_, i) => i + 1).map(n => { const on=s.scope.hizbs.includes(n); return <button key={n} type="button" aria-pressed={on} onClick={()=>patch({scope:{...s.scope,hizbs:on?s.scope.hizbs.filter(x=>x!==n):[...s.scope.hizbs,n]}})} className="rounded-lg py-2 text-xs font-extrabold" style={{background:on?GREEN:"rgba(255,255,255,.07)",color:on?"#0f2d1f":"rgba(255,255,255,.7)"}}>{n}</button>; })}
              </div>
              <p className="mt-2 text-[11px] text-white/45">{s.scope.hizbs.length} selected</p>
            </>}

            {scopeTab === "surah" && <>
              <Label>Choose Surah (1–114)</Label>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10">
                {Array.from({ length: 114 }, (_, i) => i + 1).map(n => { const selected=s.scope.ranges.some(r=>r.surah===n); return <button key={n} type="button" aria-pressed={selected} title={`Surah ${n}`} onClick={()=>patch({scope:{...s.scope,ranges:selected?s.scope.ranges.filter(r=>r.surah!==n):[...s.scope.ranges,{surah:n,from:1,to:SURAH_AYAH_COUNTS[n-1]}]}})} className="rounded-lg py-2 text-xs font-extrabold" style={{background:selected?GREEN:"rgba(255,255,255,.07)",color:selected?"#0f2d1f":"rgba(255,255,255,.7)"}}>{n}</button>; })}
              </div>
              {s.scope.ranges.length > 0 && <p className="mt-2 text-[11px] text-white/55">Selected: {s.scope.ranges.map(r=>r.surah).sort((a,b)=>a-b).join(", ")}</p>}
            </>}

            {scopeTab === "pages" && <>
              <Label>Enter Mushaf pages (1–604)</Label>
              <input className={FIELD} placeholder="e.g. 1-5, 20, 30-32" value={pagesInput} onChange={e=>{setPagesInput(e.target.value);const vals=e.target.value.split(",").flatMap(part=>{const m=part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);if(!m)return[];const a=+m[1],b=+(m[2]||m[1]);return b>=a&&b-a<=603?Array.from({length:b-a+1},(_,i)=>a+i):[];});patch({scope:{...s.scope,pages:[...new Set(vals)].filter(n=>n>=1&&n<=604)}});}} />
            </>}
          </Card>

          <Card title="Stages" icon={<Trophy size={15} />}>
            <p className="mb-3 text-[11px] leading-relaxed text-white/50">
              Every reciter goes through each stage in order. In each stage they pick one numbered question and recite it.
            </p>
            <div className="grid gap-2">
              {s.stage_types.map((t, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-black text-white/80">{i + 1}</span>
                  <select className={FIELD} value={t}
                    onChange={(e) => patch({ stage_types: s.stage_types.map((x, k) => (k === i ? (e.target.value as QuranStageType) : x)) })}>
                    {(Object.keys(STAGE_TYPE_LABEL) as QuranStageType[]).map((k) => <option key={k} value={k} style={{ color: "#000" }}>{STAGE_TYPE_LABEL[k].title}</option>)}
                  </select>
                  <button type="button" aria-label="Remove stage" disabled={s.stage_types.length <= 1}
                    onClick={() => patch({ stage_types: s.stage_types.filter((_, k) => k !== i) })}
                    className="rounded-lg p-2.5 text-white/50 hover:bg-white/10 disabled:opacity-30"><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
            {s.stage_types.length < 8 && (
              <button type="button" onClick={() => patch({ stage_types: [...s.stage_types, "recitation"] })}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold" style={{ color: GREEN }}>
                <Plus size={14} /> Add a stage
              </button>
            )}
            {hasTajweed && <div className="mt-4 rounded-xl border border-white/10 bg-white/[.04] p-3 text-[11px] leading-relaxed text-white/65">Tajweed questions are generated only from the curated verified example bank. No rule is inferred from a word. If selected verses contain too few verified examples, fewer questions are generated.</div>}
          </Card>

          <RoundsCard value={tourFit} stageCount={s.stage_types.length} onChange={setTour} accent={GREEN} />

          <Card title="Numbers" icon={<Settings2 size={15} />}>
            <div className="grid grid-cols-3 gap-3">
              <div><Label hint="Per stage">Questions to pick from</Label>
                <select className={FIELD} value={s.tiles_per_stage} onChange={(e) => patch({ tiles_per_stage: Number(e.target.value) })}>
                  {[5, 8, 10, 12, 15, 20, 25, 30].map((n) => <option key={n} value={n} style={{ color: "#000" }}>{n}</option>)}
                </select></div>
              <div><Label>Marks per question</Label>
                <input type="number" min={1} className={FIELD} value={s.marks_per_question} onChange={(e) => patch({ marks_per_question: Math.max(1, Number(e.target.value) || 1) })} /></div>
              <div><Label>Seconds to recite</Label>
                <input type="number" min={30} step={10} className={FIELD} value={s.seconds_per_question} onChange={(e) => patch({ seconds_per_question: Math.max(30, Number(e.target.value) || 30) })} /></div>
            </div>
          </Card>
        </>
      )}

      {step === 2 && (
        <>
          <Card title="Mistakes" icon={<Gavel size={15} />}>
            <p className="mb-3 text-[11px] leading-relaxed text-white/50">
              During the live, the judge taps <b className="text-white/80">Major</b> (flashes on every screen) or <b className="text-white/80">Minor</b> (only the judge sees it).
              The room then suggests a score; the judge can always change it.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div><Label hint="Marks lost each time">Major mistake</Label>
                <input type="number" min={0} className={FIELD} value={s.major_penalty} onChange={(e) => patch({ major_penalty: Math.max(0, Number(e.target.value) || 0) })} /></div>
              <div><Label hint="Marks lost each time">Minor mistake</Label>
                <input type="number" min={0} className={FIELD} value={s.minor_penalty} onChange={(e) => patch({ minor_penalty: Math.max(0, Number(e.target.value) || 0) })} /></div>
            </div>
          </Card>
          <Card title="Results" icon={<Trophy size={15} />}>
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span><span className="block text-sm font-bold text-white">Show a leaderboard</span>
                <span className="block text-[11px] text-white/45">Reciters see the ranking when you reveal results.</span></span>
              <input type="checkbox" checked={leaderboard} onChange={(e) => setLeaderboard(e.target.checked)} className="h-5 w-5 accent-[#4ade80]" />
            </label>
          </Card>
          <Card title="Summary">
            <ul className="grid gap-1.5 text-[13px] text-white/75">
              <li><b className="text-white">{title || "—"}</b></li>
              <li>{describeScope(s.scope)} · {s.stage_types.length} stage{s.stage_types.length === 1 ? "" : "s"} · {s.tiles_per_stage} questions each</li>
              <li>{s.marks_per_question} marks per question · {s.seconds_per_question}s to recite</li>
              <li>Major −{s.major_penalty} · Minor −{s.minor_penalty}</li>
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
        {step > 0 && <MusabaqahButton variant="secondary" accent={GREEN} grow={false} disabled={busy} onClick={() => setStep(step - 1)}>Back</MusabaqahButton>}
        {step < 2 ? (
          <MusabaqahButton variant="primary" accent={GREEN} disabled={!!error} onClick={() => setStep(step + 1)}>Next <ArrowRight size={16} /></MusabaqahButton>
        ) : (
          <MusabaqahButton variant="primary" accent={GREEN} disabled={busy} onClick={create}>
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
  const [event, setEvent] = useCached<any>(`quran:ev:${eventId}`, null);
  const [fresh, setFresh] = useState(false);
  const [counts, setCounts] = useCached(`quran:counts:${eventId}`, { questions: 0, pending: 0, admitted: 0, judges: 0 });
  const [loading, setLoading] = useState(() => !hasCached(`quran:ev:${eventId}`));
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ title: string; startAt: string; regOpens: string; regCloses: string; seconds: number; major: number; minor: number } | null>(null);

  const load = useCallback(async () => {
    const [{ data: ev }, q, pend, adm, j] = await Promise.all([
      supabase.from("general_musabaqah_events").select("*").eq("id", eventId).maybeSingle(),
      supabase.from("general_musabaqah_questions").select("id", { count: "exact", head: true }).eq("event_id", eventId).eq("status", "approved"),
      supabase.from("general_musabaqah_registrations").select("id", { count: "exact", head: true }).eq("event_id", eventId).in("status", ["pending", "waitlisted"]),
      supabase.from("general_musabaqah_participants").select("id", { count: "exact", head: true }).eq("event_id", eventId),
      supabase.from("general_musabaqah_judges").select("id", { count: "exact", head: true }).eq("event_id", eventId),
    ]);
    setEvent(ev);
    setCounts({ questions: q.count || 0, pending: pend.count || 0, admitted: adm.count || 0, judges: j.count || 0 });
    setLoading(false);
    setFresh(true);
  }, [eventId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (event) setTournamentDraft(readTournament(event) || DEFAULT_TOURNAMENT(event.category_targets?.quran?.stage_types?.length || 1)); }, [event]);
  useEffect(() => {
    const ch = supabase.channel(`quran-prelive-${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_registrations", filter: `event_id=eq.${eventId}` }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_participants", filter: `event_id=eq.${eventId}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [eventId, load]);

  const settings = useMemo(() => readQuranSettings(event), [event]);
  useEffect(() => {
    if (fresh && event && settings && !edit) {
      setEdit({ title: event.title || "", startAt: toLocalInput(event.start_time), regOpens: toLocalInput(event.registration_opens_at), regCloses: toLocalInput(event.registration_closes_at), seconds: settings.seconds_per_question, major: settings.major_penalty, minor: settings.minor_penalty });
    }
  }, [fresh, event, settings, edit]);

  // Simple settings: always shown before the live; while live, opened on demand.
  const [section, setSection] = useState<QuickSection | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [jump, setJump] = useState(0);
  const [tournamentDraft, setTournamentDraft] = useState<TournamentSettings | null>(null);
  const openSettings = () => { setShowSettings(true); setJump((n) => n + 1); };
  useEffect(() => {
    if (jump) document.getElementById("prelive-settings")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [jump]);

  if (loading) return <MusabaqahShell><div className="flex justify-center py-20"><Loader2 className="animate-spin" color={GREEN} /></div></MusabaqahShell>;
  if (!event) return (
    <MusabaqahShell><MusabaqahEmpty title="Competition not found">
      <MusabaqahButton variant="secondary" accent={GREEN} grow={false} onClick={() => navigate("/musabaqah/quran")}>Back to list</MusabaqahButton>
    </MusabaqahEmpty></MusabaqahShell>
  );

  const st = STATUS_PILL[event.status] || STATUS_PILL.draft;
  const isLive = ["in_progress", "paused"].includes(event.status);
  const isDone = ["completed", "archived"].includes(event.status);
  const regOpen = event.status === "registration_open";
  const tournament = tournamentDraft || readTournament(event) || DEFAULT_TOURNAMENT(settings?.stage_types.length || 1);

  const setStatus = async (status: string, note: string) => {
    setBusy("status");
    const { error } = await supabase.from("general_musabaqah_events").update({ status }).eq("id", eventId);
    setBusy(null);
    if (error) { toast({ title: "Could not update", description: error.message, variant: "destructive" }); return; }
    toast({ title: note }); load();
  };

  const saveSettings = async () => {
    if (!edit || !settings) return;
    if (!edit.title.trim()) { toast({ title: "Give the competition a name.", variant: "destructive" }); return; }
    setBusy("save");
    const next: QuranSettings = { ...settings, seconds_per_question: edit.seconds, major_penalty: edit.major, minor_penalty: edit.minor };
    const { error } = await supabase.from("general_musabaqah_events").update({
      title: edit.title.trim(),
      start_time: fromLocalInput(edit.startAt), competition_date: edit.startAt ? edit.startAt.slice(0, 10) : null,
      registration_opens_at: fromLocalInput(edit.regOpens), registration_closes_at: fromLocalInput(edit.regCloses), question_time_seconds: edit.seconds,
      category_targets: { ...(event.category_targets || {}), quran: next },
    }).eq("id", eventId);
    setBusy(null);
    if (error) { toast({ title: "Could not save", description: error.message, variant: "destructive" }); return; }
    toast({ title: "Settings saved" }); setFresh(false); setEdit(null); load();
  };

  const saveTournament = async () => {
    if (!tournamentDraft || !settings) return;
    const validation = validateTournament(tournamentDraft, settings.stage_types.length);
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

  const regenerate = async () => {
    if (!settings) return;
    if (!window.confirm("Replace every question with a fresh random set from the same verses?")) return;
    setBusy("regen");
    try {
      const { data: stages, error: sErr } = await supabase.from("general_musabaqah_stages").select("id,stage_order").eq("event_id", eventId).order("stage_order");
      if (sErr || !stages?.length) throw new Error(sErr?.message || "This competition has no stages");
      const pool = await fetchQuranPool(settings.scope, settings.stage_types.includes("tajweed"));
      const used = new Set<string>(); const tajweedUsed = new Set<string>(); const rows: any[] = [];
      let short = 0;
      settings.stage_types.forEach((t, i) => {
        const stageId = stages[i]?.id; if (!stageId) return;
        if (t === "tajweed") {
          const generated = buildTajweedQuestionRows({ eventId, stageId, pool, marks: settings.marks_per_question, tiles: settings.tiles_per_stage, used: tajweedUsed });
          if (generated.length < settings.tiles_per_stage) short += 1;
          rows.push(...generated);
        } else rows.push(...buildQuranQuestionRows({ eventId, stageId, type: t, pool, tiles: settings.tiles_per_stage, marks: settings.marks_per_question, used }));
      });
      await Promise.all(stages.map(stage => supabase.from("general_musabaqah_stages").update({
        question_count: rows.filter(row => row.stage_id === stage.id).length,
      }).eq("id", stage.id)));
      const { error: dErr } = await supabase.from("general_musabaqah_questions").delete().eq("event_id", eventId);
      if (dErr) throw new Error(dErr.message);
      if (rows.length) { const { error: iErr } = await supabase.from("general_musabaqah_questions").insert(rows); if (iErr) throw new Error(iErr.message); }
      toast({ title: `${rows.length} new questions ready`, description: short ? `${short} stage(s) had fewer verified/available questions than requested.` : undefined });
    } catch (e: any) {
      toast({ title: "Could not regenerate", description: e?.message || "Check your connection.", variant: "destructive" });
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
    { ok: counts.questions > 0, key: "questions" as QuickSection, label: "Questions ready", detail: `${counts.questions} approved question${counts.questions === 1 ? "" : "s"}` },
    { ok: counts.judges > 0, key: "judges" as QuickSection, label: "Judge assigned", detail: `${counts.judges} judge${counts.judges === 1 ? "" : "s"}` },
    { ok: counts.admitted > 0, key: "reciters" as QuickSection, label: "Reciters admitted", detail: `${counts.admitted} admitted${counts.pending ? ` · ${counts.pending} waiting for approval` : ""}` },
  ];
  const ready = checks.every((c) => c.ok);

  return (
    <MusabaqahShell>
      <MusabaqahHeader title={event.title} arabic="قبل البث المباشر" accent={GREEN} icon={<Mic size={30} />}
        subtitle={settings ? `${describeScope(settings.scope)} · ${settings.stage_types.length} stages` : undefined}
        onBack={() => navigate("/musabaqah/quran")} backLabel="Qur’an competitions" />
      <div className="-mt-3 mb-2 flex justify-center">
        <button type="button" onClick={openSettings}
          className="rounded-full border border-white/15 bg-white/[.04] px-3 py-1.5 text-[11px] font-bold text-white/75 hover:bg-white/10">
          Edit competition name & details <ChevronRight size={12} className="ml-1 inline" />
        </button>
      </div>
      <div className="mb-4 flex justify-center">
        <button type="button" onClick={openSettings}
          aria-label="Edit competition status and details" className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4ade80]">
          <MusabaqahPill label={st.label} tone={st.tone} />
        </button>
      </div>

      {isDone ? (
        <Card>
          <p className="mb-3 text-sm text-white/70">This competition has finished.</p>
          <div className="flex gap-2">
            <MusabaqahButton variant="primary" accent={GREEN} onClick={() => navigate(`/student/musabaqah/general/${eventId}/leaderboard`)}><Trophy size={16} /> Leaderboard</MusabaqahButton>
            <MusabaqahButton variant="secondary" accent={GREEN} onClick={() => navigate(`/musabaqah/general/${eventId}/editor?tab=results`)}>Results</MusabaqahButton>
          </div>
        </Card>
      ) : (
        <>
          {/* 1 · readiness */}
          <Card title="Ready to go live?" icon={<Check size={15} />}>
            <ul className="mb-4 grid gap-2">
              {checks.map((c) => (
                <li key={c.label}>
                  <button type="button" onClick={() => setSection(section === c.key ? null : c.key)} aria-expanded={section === c.key}
                    aria-label={`Manage ${c.label.toLowerCase()}`}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4ade80]"
                    style={{ background: "rgba(255,255,255,.05)" }}>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                      style={{ background: c.ok ? GREEN : "rgba(251,191,36,.18)", color: c.ok ? "#0f2d1f" : "#fbbf24" }}>
                      {c.ok ? <Check size={14} /> : <CircleAlert size={14} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-bold text-white">{c.label}</span>
                      <span className="block text-[11px] text-white/50">{c.detail}</span>
                    </span>
                    <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-300"><span className="hidden sm:inline">Edit</span><ChevronRight size={15} className={section === c.key ? "rotate-90" : ""} /></span>
                  </button>
                  {section === c.key && <QuickManage eventId={eventId} section={c.key} isLive={isLive} onChange={load} />}
                </li>
              ))}
            </ul>
            <MusabaqahButton variant="primary" accent={GREEN} disabled={!ready && !isLive} onClick={goLive}>
              <Mic size={17} /> {isLive ? "Return to the live room" : "Go live"} <ChevronRight size={16} />
            </MusabaqahButton>
            {!ready && !isLive && <p className="mt-2 text-center text-[11px] text-white/45">Finish the items above to unlock Go live.</p>}
            {!isLive && ready && <p className="mt-2 text-center text-[11px] text-white/45">Admitted reciters are taken into the live room automatically.</p>}
          </Card>

          <Card title="Autofill Qur’an & Tajweed questions" icon={<BookOpen size={15} />}>
            <p className="mb-2 text-[11px] leading-relaxed text-white/65">
              Generate questions automatically from this competition’s selected range: {settings ? describeScope(settings.scope) : "saved Qur’an selection"}.
              Recitation and continuation questions use the <b className="text-white">complete ayah</b>, never a fragment cut at a page or Hizb boundary.
            </p>
            <p className="mb-3 text-[11px] leading-relaxed text-white/50">
              Tajweed stages are filled from the standard Qur’an Tajweed markings. Every marked rule occurrence in the complete ayah is included with its rule name for the judge.
            </p>
            <MusabaqahButton variant="primary" accent={GREEN} disabled={!!busy || isLive || !settings} onClick={regenerate}>
              {busy === "regen" ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              Autofill from selected Juz / Hizb / Surah / pages
            </MusabaqahButton>
          </Card>

          <Card title="Tournament rounds" icon={<Trophy size={15} />}>
            <p className="mb-3 text-[11px] text-white/55">Set your preliminary, semi-final and final rounds here. This remains editable after creating the competition.</p>
            <RoundsCard value={tournament} stageCount={settings?.stage_types.length || 1} onChange={setTournamentDraft} accent={GREEN} />
            <MusabaqahButton variant="primary" accent={GREEN} disabled={busy === "tournament" || !tournamentDraft} onClick={saveTournament}>
              {busy === "tournament" ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Save tournament rounds
            </MusabaqahButton>
          </Card>
          <TournamentBracket tournament={tournament} />
          <TournamentNextSteps tournament={tournament} accent={GREEN} questions={counts.questions} judges={counts.judges} contestants={counts.admitted} registrationOpen={regOpen} />

          {/* 2 · registration */}
          {!isLive && (
            <Card title="Registration" icon={<Users size={15} />}>
              <p className="mb-3 text-[13px] text-white/70">
                {regOpen ? "Students can register now from the Qur’an Musābaqah page." : "Students cannot see this competition until you open registration."}
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {regOpen
                  ? <MusabaqahButton variant="secondary" accent={GREEN} disabled={busy === "status"} onClick={() => setStatus("registration_closed", "Registration closed")}>Close registration</MusabaqahButton>
                  : <MusabaqahButton variant="primary" accent={GREEN} disabled={busy === "status"} onClick={() => setStatus("registration_open", "Registration is open")}>Open registration</MusabaqahButton>}
                <MusabaqahButton variant="secondary" accent={GREEN} disabled={counts.pending === 0 || busy === "admit"} onClick={admitAll}>
                  {busy === "admit" ? <Loader2 size={15} className="animate-spin" /> : <UserCheck size={16} />} Admit all ({counts.pending})
                </MusabaqahButton>
              </div>
              <button type="button" onClick={() => navigate(`/musabaqah/quran/${eventId}/registrations`)} className="mt-3 text-xs font-bold" style={{ color: GREEN }}>
                Review registrations one by one →
              </button>
            </Card>
          )}

          {/* 3 · settings */}
          {settings && edit && (!isLive || showSettings) && (
            <Card id="prelive-settings" title="Settings" icon={<Settings2 size={15} />}>
              <div className="grid gap-3">
                <div><Label>Competition name</Label><input className={FIELD} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></div>
                <div><Label>Start time</Label><input type="datetime-local" className={FIELD} value={edit.startAt} onChange={(e) => setEdit({ ...edit, startAt: e.target.value })} /></div>
                <div><Label>Registration opens</Label><input type="datetime-local" className={FIELD} value={edit.regOpens} onChange={(e) => setEdit({ ...edit, regOpens: e.target.value })} /></div>
                <div><Label>Registration closes</Label><input type="datetime-local" className={FIELD} value={edit.regCloses} onChange={(e) => setEdit({ ...edit, regCloses: e.target.value })} /></div>
                <div className="grid grid-cols-3 gap-3">
                  <div><Label>Seconds to recite</Label><input type="number" min={30} step={10} className={FIELD} value={edit.seconds} onChange={(e) => setEdit({ ...edit, seconds: Math.max(30, Number(e.target.value) || 30) })} /></div>
                  <div><Label>Major −</Label><input type="number" min={0} className={FIELD} value={edit.major} onChange={(e) => setEdit({ ...edit, major: Math.max(0, Number(e.target.value) || 0) })} /></div>
                  <div><Label>Minor −</Label><input type="number" min={0} className={FIELD} value={edit.minor} onChange={(e) => setEdit({ ...edit, minor: Math.max(0, Number(e.target.value) || 0) })} /></div>
                </div>
                <div className="flex gap-2">
                  <MusabaqahButton variant="primary" accent={GREEN} disabled={busy === "save"} onClick={saveSettings}>Save settings</MusabaqahButton>
                  {!isLive && (
                    <MusabaqahButton variant="secondary" accent={GREEN} disabled={busy === "regen"} onClick={regenerate}>
                      {busy === "regen" ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} New questions
                    </MusabaqahButton>
                  )}
                </div>
              </div>
            </Card>
          )}

        </>
      )}
    </MusabaqahShell>
  );
}
