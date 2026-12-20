/*
  src/pages/admin/GeneralMusabaqahAdmin.tsx
  ─────────────────────────────────────────────────────────────
  Admin landing page for the General Subject Musabaqah module
  (Phase 1 — Section 5 of the spec).

  Lists every general_musabaqah_events row and lets the admin
  create/edit one. Clicking a card opens GeneralMusabaqahEventDetail
  (question bank + registrations + live control room live there).

  Does not touch the existing Quran Musabaqah or Quiz Musabaqah pages.
*/
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  Plus, BookOpen, Users, Calendar, Clock, Loader2, ChevronRight,
  Gavel, Settings2, Trash2, ScrollText, GraduationCap, RefreshCw,
} from "lucide-react";
import {
  MusabaqahShell, MusabaqahHeader, MusabaqahActionBar, MusabaqahButton, MusabaqahEmpty,
  MusabaqahListItem, MusabaqahIconAction, MusabaqahMeta, ACCENT,
} from "@/components/musabaqah/MusabaqahKit";

const G    = "#0f2d1f";
const GM   = "#163d28";
const GOLD = "#c9a84c";

type GMEvent = {
  id: string;
  title: string;
  subject: string;
  topic: string | null;
  status: string;
  competition_date: string | null;
  num_questions_per_student: number;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  created_at: string;
};

const STATUS_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  draft:                 { bg: "rgba(148,163,184,0.15)", text: "#94A3B8", label: "Draft" },
  registration_open:      { bg: "rgba(74,222,128,0.15)",  text: "#4ADE80", label: "Registration Open" },
  registration_closed:    { bg: "rgba(251,191,36,0.15)",  text: "#FBBF24", label: "Registration Closed" },
  in_progress:            { bg: "rgba(96,165,250,0.15)",  text: "#60A5FA", label: "In Progress" },
  paused:                { bg: "rgba(248,113,113,0.15)", text: "#F87171", label: "Paused" },
  completed:              { bg: "rgba(201,168,76,0.15)",  text: GOLD,      label: "Completed" },
  archived:               { bg: "rgba(100,116,139,0.15)", text: "#64748B", label: "Archived" },
};

const emptyDraft = () => ({
  title: "",
  subject: "",
  topic: "",
  description: "",
  instructions: "",
  source_reference: "",
  target_level: "",
  registration_opens_at: "",
  registration_closes_at: "",
  competition_date: "",
  start_time: "",
  timezone: "Africa/Lagos",
  num_questions_per_student: 10,
  question_selection_method: "hybrid",
  marks_per_question: 10,
  max_exam_time_seconds: 900,
  num_judges: 1,
  judge_scoring_system: "single",
  judges_can_modify_marks: true,
  randomize_questions: true,
  allow_question_repeat: false,
  max_attempts: 1,
  connection_loss_pauses_timer: true,
  results_visibility: "private",
  leaderboard_enabled: false,
});

export default function GeneralMusabaqahAdmin() {
  const { user, hasRole } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { toast } = useToast();
  const isStaff = hasRole("admin") || hasRole("teacher");

  const [events, setEvents]     = useState<GMEvent[]>([]);
  const [loading, setLoading]   = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving]     = useState(false);
  const [draft, setDraft]       = useState<any>(emptyDraft());
  // Pending-registration count per event, shown as a badge on each card —
  // this is what admins need to actually notice a student registered,
  // regardless of whether registration is currently open or closed.
  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});

  useEffect(() => { if (!isStaff) navigate("/student/musabaqah"); }, [isStaff]);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("general_musabaqah_events")
      .select("id,title,subject,topic,status,competition_date,num_questions_per_student,registration_opens_at,registration_closes_at,created_at")
      .not("subject", "ilike", "%quran%")
      .order("created_at", { ascending: false });
    if (error) {
      toast({ title: "Failed to load events", description: error.message, variant: "destructive" });
    } else {
      setEvents((data as GMEvent[]) || []);
    }
    setLoading(false);
  };

  const loadPendingCounts = async () => {
    const { data, error } = await supabase
      .from("general_musabaqah_registrations")
      .select("event_id")
      .eq("status", "pending");
    if (error) return;
    const counts: Record<string, number> = {};
    (data || []).forEach((r: any) => { counts[r.event_id] = (counts[r.event_id] || 0) + 1; });
    setPendingCounts(counts);
  };

  useEffect(() => { load(); loadPendingCounts(); }, []);

  // Live: a student registering (or an admin approving/rejecting elsewhere)
  // should update this list's badges immediately, not just on next visit.
  useEffect(() => {
    const ch = supabase
      .channel("gm-admin-list-registrations")
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_registrations" }, () => loadPendingCounts())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []);

  const openCreate = () => {
    setDraft(emptyDraft());
    setDialogOpen(true);
  };

  // The central Al-Musabaqah Create New selector opens this existing form directly.
  useEffect(() => {
    if (searchParams.get("create") === "1") {
      openCreate();
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const handleCreate = async () => {
    if (!draft.title.trim() || !draft.subject.trim()) {
      toast({ title: "Title and subject are required", variant: "destructive" });
      return;
    }
    setSaving(true);
    const payload: Record<string, any> = {
      title: draft.title.trim(),
      subject: draft.subject.trim(),
      topic: draft.topic.trim() || null,
      description: draft.description.trim() || null,
      instructions: draft.instructions.trim() || null,
      source_reference: draft.source_reference.trim() || null,
      target_level: draft.target_level.trim() || null,
      registration_opens_at: draft.registration_opens_at || null,
      registration_closes_at: draft.registration_closes_at || null,
      competition_date: draft.competition_date || null,
      start_time: draft.start_time || null,
      timezone: draft.timezone,
      num_questions_per_student: Number(draft.num_questions_per_student) || 10,
      question_selection_method: draft.question_selection_method,
      marks_per_question: Number(draft.marks_per_question) || 10,
      max_exam_time_seconds: Number(draft.max_exam_time_seconds) || 900,
      num_judges: Number(draft.num_judges) || 1,
      judge_scoring_system: draft.judge_scoring_system,
      judges_can_modify_marks: draft.judges_can_modify_marks,
      randomize_questions: draft.randomize_questions,
      allow_question_repeat: draft.allow_question_repeat,
      max_attempts: Number(draft.max_attempts) || 1,
      connection_loss_pauses_timer: draft.connection_loss_pauses_timer,
      results_visibility: draft.results_visibility,
      leaderboard_enabled: draft.leaderboard_enabled,
      created_by: user?.id ?? null,
    };
    const { data, error } = await supabase
      .from("general_musabaqah_events")
      .insert(payload)
      .select("id")
      .single();
    setSaving(false);
    if (error) {
      toast({ title: "Could not create Musabaqah", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Musabaqah created" });
    setDialogOpen(false);
    await load();
    if (data?.id) navigate(`/musabaqah/general/${data.id}`);
  };

  const deleteEvent = async (id: string, title: string) => {
    if (!window.confirm(`Delete "${title}"? This removes all its questions, registrations and results.`)) return;
    const { error } = await supabase.from("general_musabaqah_events").delete().eq("id", id);
    if (error) {
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Musabaqah deleted" });
      setEvents(prev => prev.filter(e => e.id !== id));
    }
  };

  return (
    <MusabaqahShell maxWidth={720}>
      <MusabaqahHeader
        title="Subject Musābaqah" arabic="مسابقة المواد" accent={ACCENT.subject}
        icon={<GraduationCap size={30} />}
        subtitle="Hadith, Fiqh, Tawheed, Nahw and any other subject — live oral examinations."
        onBack={() => navigate("/musabaqah/quiz")} backLabel="Back to Quiz Musābaqah"
      />

      <MusabaqahActionBar>
        <MusabaqahButton variant="primary" accent={ACCENT.subject} onClick={openCreate}>
          <Plus size={18} /> New Musabaqah
        </MusabaqahButton>
        <MusabaqahButton variant="icon" title="Refresh" onClick={() => { load(); loadPendingCounts(); }}>
          <RefreshCw size={16} />
        </MusabaqahButton>
      </MusabaqahActionBar>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: 60 }}>
          <Loader2 className="animate-spin" color={ACCENT.subject} size={28} />
        </div>
      ) : events.length === 0 ? (
        <MusabaqahEmpty icon={<BookOpen size={38} />} title="No subject competitions yet"
          hint="Create the first one to get started.">
          <MusabaqahButton variant="primary" accent={ACCENT.subject} grow={false} onClick={openCreate}>
            Create the first one
          </MusabaqahButton>
        </MusabaqahEmpty>
      ) : (
        <div>
          {events.map(ev => {
            const sc = STATUS_COLORS[ev.status] || STATUS_COLORS.draft;
            return (
              <MusabaqahListItem
                key={ev.id}
                accent={ACCENT.subject}
                icon={<GraduationCap size={22} />}
                title={ev.title}
                highlight={ev.status === "in_progress"}
                onClick={() => navigate(`/musabaqah/general/${ev.id}`)}
                pills={<>
                  <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide"
                    style={{ background: sc.bg, color: sc.text, border: `1px solid ${sc.text}55` }}>{sc.label}</span>
                  {!!pendingCounts[ev.id] && (
                    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold"
                      style={{ background: "#FBBF24", color: "#1a1400" }}>
                      <Users size={10} /> {pendingCounts[ev.id]} awaiting review
                    </span>
                  )}
                </>}
                subtitle={`${ev.subject}${ev.topic ? ` — ${ev.topic}` : ""}`}
                meta={<>
                  <MusabaqahMeta icon={<Calendar size={12} />}>{ev.competition_date || "No date set"}</MusabaqahMeta>
                  <MusabaqahMeta icon={<ScrollText size={12} />}>{ev.num_questions_per_student} Q/student</MusabaqahMeta>
                </>}
                actions={
                  <MusabaqahIconAction title="Delete" onClick={() => deleteEvent(ev.id, ev.title)}>
                    <Trash2 size={15} />
                  </MusabaqahIconAction>
                }
              />
            );
          })}
        </div>
      )}

      {/* ── Create dialog ─────────────────────────────────────────────── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create General Subject Musabaqah</DialogTitle>
          </DialogHeader>

          <div style={{ display: "grid", gap: 16, paddingTop: 8 }}>
            <Section title="Basic Information" icon={<BookOpen size={14} />}>
              <FieldRow>
                <Field label="Title *">
                  <Input value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })}
                    placeholder="e.g. An-Nawawi Hadith Musabaqah" />
                </Field>
                <Field label="Subject *">
                  <Input value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })}
                    placeholder="Hadith, Fiqh, Tawheed, Nahw..." />
                </Field>
              </FieldRow>
              <FieldRow>
                <Field label="Topic">
                  <Input value={draft.topic} onChange={e => setDraft({ ...draft, topic: e.target.value })}
                    placeholder="e.g. An-Nawawi Hadith 1–5" />
                </Field>
                <Field label="Target Level">
                  <Input value={draft.target_level} onChange={e => setDraft({ ...draft, target_level: e.target.value })}
                    placeholder="e.g. Intermediate" />
                </Field>
              </FieldRow>
            </Section>


            <Section title="Schedule" icon={<Calendar size={14} />}>
              <FieldRow>
                <Field label="Registration opens">
                  <Input type="datetime-local" value={draft.registration_opens_at}
                    onChange={e => setDraft({ ...draft, registration_opens_at: e.target.value })} />
                </Field>
                <Field label="Registration closes">
                  <Input type="datetime-local" value={draft.registration_closes_at}
                    onChange={e => setDraft({ ...draft, registration_closes_at: e.target.value })} />
                </Field>
              </FieldRow>
              <FieldRow>
                <Field label="Competition date">
                  <Input type="date" value={draft.competition_date}
                    onChange={e => setDraft({ ...draft, competition_date: e.target.value })} />
                </Field>
                <Field label="Start time">
                  <Input type="datetime-local" value={draft.start_time}
                    onChange={e => setDraft({ ...draft, start_time: e.target.value })} />
                </Field>
              </FieldRow>
            </Section>

            <details className="rounded-xl border border-slate-200 p-3">
              <summary className="cursor-pointer select-none text-sm font-semibold text-slate-700">More settings (optional)</summary>
              <div className="mt-4 grid gap-4">
                <Section title="Instructions and source" icon={<BookOpen size={14} />}>
                  <Field label="Description">
                    <Textarea rows={2} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} />
                  </Field>
                  <Field label="Instructions for students">
                    <Textarea rows={2} value={draft.instructions} onChange={e => setDraft({ ...draft, instructions: e.target.value })} />
                  </Field>
                  <Field label="Source / reference material">
                    <Textarea rows={2} value={draft.source_reference} onChange={e => setDraft({ ...draft, source_reference: e.target.value })} placeholder="Book, lesson, chapter or material used for this competition" />
                  </Field>
                </Section>
            <Section title="Competition Configuration" icon={<Settings2 size={14} />}>
              <FieldRow>
                <Field label="Questions per student">
                  <Input type="number" min={1} value={draft.num_questions_per_student}
                    onChange={e => setDraft({ ...draft, num_questions_per_student: e.target.value })} />
                </Field>
                <Field label="Marks per question">
                  <Input type="number" min={1} value={draft.marks_per_question}
                    onChange={e => setDraft({ ...draft, marks_per_question: e.target.value })} />
                </Field>
              </FieldRow>
              <FieldRow>
                <Field label="Max exam time (seconds)">
                  <Input type="number" min={60} value={draft.max_exam_time_seconds}
                    onChange={e => setDraft({ ...draft, max_exam_time_seconds: e.target.value })} />
                </Field>
                <Field label="Max attempts">
                  <Input type="number" min={1} value={draft.max_attempts}
                    onChange={e => setDraft({ ...draft, max_attempts: e.target.value })} />
                </Field>
              </FieldRow>
              <Field label="Question selection method">
                <Select value={draft.question_selection_method} onValueChange={v => setDraft({ ...draft, question_selection_method: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Manual (judge chooses)</SelectItem>
                    <SelectItem value="random">Random</SelectItem>
                    <SelectItem value="category_based">Category-based</SelectItem>
                    <SelectItem value="hybrid">Hybrid (recommended)</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <ToggleRow label="Randomize questions" checked={draft.randomize_questions}
                onChange={v => setDraft({ ...draft, randomize_questions: v })} />
              <ToggleRow label="Allow question repeat across students" checked={draft.allow_question_repeat}
                onChange={v => setDraft({ ...draft, allow_question_repeat: v })} />
              <ToggleRow label="Connection loss pauses the timer" checked={draft.connection_loss_pauses_timer}
                onChange={v => setDraft({ ...draft, connection_loss_pauses_timer: v })} />
            </Section>

            <Section title="Judges" icon={<Gavel size={14} />}>
              <FieldRow>
                <Field label="Number of judges">
                  <Input type="number" min={1} value={draft.num_judges}
                    onChange={e => setDraft({ ...draft, num_judges: e.target.value })} />
                </Field>
                <Field label="Scoring system">
                  <Select value={draft.judge_scoring_system} onValueChange={v => setDraft({ ...draft, judge_scoring_system: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="single">Single judge</SelectItem>
                      <SelectItem value="averaged">Averaged across judges</SelectItem>
                      <SelectItem value="lead_override">Lead judge can override</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </FieldRow>
              <ToggleRow label="Judges can modify marks" checked={draft.judges_can_modify_marks}
                onChange={v => setDraft({ ...draft, judges_can_modify_marks: v })} />
            </Section>

            <Section title="Results" icon={<Users size={14} />}>
              <Field label="Results visibility">
                <Select value={draft.results_visibility} onValueChange={v => setDraft({ ...draft, results_visibility: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="private">Private (admin only)</SelectItem>
                    <SelectItem value="visible_after_completion">Visible after completion</SelectItem>
                    <SelectItem value="published">Published</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <ToggleRow label="Enable leaderboard" checked={draft.leaderboard_enabled}
                onChange={v => setDraft({ ...draft, leaderboard_enabled: v })} />
            </Section>

              </div>
            </details>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={saving} style={{ background: G, color: "#fff" }}>
              {saving ? <Loader2 size={16} className="animate-spin mr-1" /> : null}
              Create Musabaqah
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </MusabaqahShell>
  );
}

/* ── small layout helpers ──────────────────────────────────────────── */
function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 10, padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, fontWeight: 700, fontSize: 13, color: "#374151" }}>
        {icon} {title}
      </div>
      <div style={{ display: "grid", gap: 10 }}>{children}</div>
    </div>
  );
}
function FieldRow({ children }: { children: React.ReactNode }) {
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10 }}>{children}</div>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label style={{ fontSize: 12, marginBottom: 4, display: "block" }}>{label}</Label>
      {children}
    </div>
  );
}
function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <Label style={{ fontSize: 13 }}>{label}</Label>
      <Switch checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
