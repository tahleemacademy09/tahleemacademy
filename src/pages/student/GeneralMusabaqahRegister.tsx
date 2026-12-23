/*
  src/pages/student/GeneralMusabaqahRegister.tsx
  ─────────────────────────────────────────────────────────────
  Student-facing entry point for the General Subject Musabaqah
  module (Sections 2/3/4/17 of the spec).

  Lists events open for registration. For each event shows the
  student's own registration status:
    (not registered) → Register form
    pending           → "Awaiting admin approval"
    rejected/waitlisted → status message
    admitted          → access code + "Enter Waiting Room"
    completed         → "Completed"

  Admin/teacher who land here (e.g. via a shared link) are bounced
  to the admin management page instead.
*/
import { useCached, hasCached } from "@/lib/useCached";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { getCompetitionKickoffMs, getRegistrationCloseMs, getRegistrationOpenMs } from "@/lib/musabaqahTiming";
import BigCountdown from "@/components/musabaqah/BigCountdown";
import {
  BookOpen, Calendar, Loader2, CheckCircle2, Clock3, XCircle,
  KeyRound, Copy, ArrowRight, Trophy,
} from "lucide-react";

const G    = "#0f2d1f";
const GM   = "#163d28";
const GOLD = "#c9a84c";
const LINE = "rgba(201,168,76,0.45)";
const solidBtn = { background: `linear-gradient(135deg, #e3c677, ${GOLD})`, color: G, fontWeight: 800, width: "100%", height: 46, borderRadius: 12 };
const lineBtn = { background: "transparent", borderColor: LINE, color: GOLD, fontWeight: 700, width: "100%", height: 46, borderRadius: 12 };

// Registered students count down to kickoff (the same target used on the
// Waiting Room and admin Event Detail pages — see src/lib/musabaqahTiming.ts
// so all three never drift apart); everyone else counts down to the
// registration deadline. Once a target's time has passed, the countdown
// hides itself rather than show a stale "0:00" — the status badge
// (registration closed / admitted / etc.) covers that case instead.
function EventCountdown({ targetMs, prefix, onDone }: { targetMs: number | null; prefix: string; onDone: () => void }) {
  const [arrived, setArrived] = useState(targetMs !== null && targetMs <= Date.now());
  if (targetMs === null || arrived) return null;
  return (
    <div style={{ margin: "4px 0 12px", padding: "14px 8px", borderRadius: 14, border: `1px solid ${LINE}`, background: "rgba(0,0,0,0.22)" }}>
      <BigCountdown targetMs={targetMs} color={GOLD} label={prefix} onArrive={() => { setArrived(true); onDone(); }} />
    </div>
  );
}

type GMEvent = {
  id: string; title: string; subject: string; topic: string | null;
  status: string; competition_date: string | null; start_time: string | null; target_level: string | null;
  instructions: string | null; registration_opens_at: string | null; registration_closes_at: string | null;
};
type GMRegistration = {
  id: string; event_id: string; status: string; full_name: string;
};

const eventSignature = (e: any) =>
  [e.status, e.title, e.start_time, e.competition_date, e.registration_opens_at, e.registration_closes_at].join("|");

// variant="quran" shows only Qur'an competitions (subject contains "quran"); the default shows every other subject.
export default function GeneralMusabaqahRegister({ variant = "subject" }: { variant?: "subject" | "quran" } = {}) {
  const isQuranList = variant === "quran";
  const { user, profile, hasRole } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const selectedEventId = searchParams.get("event");
  const autoOpenedEvent = useRef<string | null>(null);
  const { toast } = useToast();
  const isStaff = hasRole("admin") || hasRole("teacher");

  const listKey = `register:${isQuranList}`;
  const [events, setEvents]   = useCached<GMEvent[]>(`${listKey}:events`, []);
  const [regs, setRegs]       = useCached<Record<string, GMRegistration>>(`${listKey}:regs`, {});
  const [codes, setCodes]     = useCached<Record<string, string>>(`${listKey}:codes`, {}); // event_id -> code
  const [loading, setLoading] = useState(() => !hasCached(`${listKey}:events`));

  const [dialogEvent, setDialogEvent] = useState<GMEvent | null>(null);
  const [form, setForm] = useState({ full_name: "", level_class: "", phone: "" });
  const [submitting, setSubmitting] = useState(false);
  // Re-renders the cards when a countdown reaches zero, so buttons appear on time.
  const [, setTick] = useState(0);
  const refresh = () => setTick(t => t + 1);

  useEffect(() => { if (isStaff) navigate(isQuranList ? "/musabaqah/quran" : "/musabaqah/general"); }, [isStaff]);

  const load = async (silent = false) => {
    if (!user) return;
    if (!silent && !hasCached(`${listKey}:events`)) setLoading(true);

    const evQuery = supabase
      .from("general_musabaqah_events")
      .select("id,title,subject,topic,status,competition_date,start_time,target_level,instructions,registration_opens_at,registration_closes_at")
      .in("status", ["registration_open", "registration_closed", "in_progress", "paused", "revealing", "completed"]);
    const { data: ev, error: evError } = await (isQuranList ? evQuery.ilike("subject", "%quran%") : evQuery.not("subject", "ilike", "%quran%"))
      .order("competition_date", { ascending: true });
    // A failed request (weak network) must not empty the page.
    if (evError) { setLoading(false); return; }
    setEvents((ev as GMEvent[]) || []);
    ((ev as GMEvent[]) || []).forEach(e => { seenRef.current[e.id] = eventSignature(e); });

    const { data: rg, error: rgError } = await supabase
      .from("general_musabaqah_registrations")
      .select("id,event_id,status,full_name")
      .eq("user_id", user.id);
    if (rgError) { setLoading(false); return; }
    const regMap: Record<string, GMRegistration> = {};
    (rg || []).forEach(r => { regMap[r.event_id] = r as GMRegistration; });
    setRegs(regMap);
    regsRef.current = regMap;

    const admittedRegIds = (rg || []).filter(r => r.status === "admitted").map(r => r.id);
    if (admittedRegIds.length) {
      const { data: ac } = await supabase
        .from("general_musabaqah_access_codes")
        .select("registration_id,code,event_id")
        .in("registration_id", admittedRegIds);
      const codeMap: Record<string, string> = {};
      (ac || []).forEach(c => { codeMap[c.event_id] = c.code; });
      setCodes(codeMap);
    }

    setLoading(false);
  };

  useEffect(() => { load(); }, [user]);

  // Live: the list updates by itself, and the moment the admin starts a competition this student
  // is admitted to, they are taken straight into the live room — no refresh, no tapping Join.
  const regsRef = useRef<Record<string, GMRegistration>>({});
  const seenRef = useRef<Record<string, string>>({});
  useEffect(() => {
    if (!user?.id || isStaff) return;
    const ch = supabase.channel(`gm-register-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_events" }, (payload: any) => {
        const row = payload?.new;
        if (!row?.id) { load(true); return; }
        // A running competition changes many times a minute: react only to what this page shows.
        const before = seenRef.current[row.id];
        const after = eventSignature(row);
        if (before === after) return;
        seenRef.current[row.id] = after;
        load(true);
        if (row.status === "in_progress" && before && before.split("|")[0] !== "in_progress" && regsRef.current[row.id]?.status === "admitted") {
          toast({ title: "The competition has started", description: "Taking you into the live room…" });
          navigate(`/musabaqah/general/${row.id}/exam`);
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_registrations", filter: `user_id=eq.${user.id}` }, () => load(true))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, isStaff]); // eslint-disable-line react-hooks/exhaustive-deps

  const openRegister = (ev: GMEvent) => {
    setForm({
      full_name: profile?.full_name || "",
      level_class: profile?.course_level || profile?.level || "",
      phone: profile?.phone || "",
    });
    setDialogEvent(ev);
  };

  // When the student taps a specific competition on the Musabaqah hub,
  // open that exact competition directly instead of making them select it again.
  useEffect(() => {
    if (!selectedEventId || loading || autoOpenedEvent.current === selectedEventId) return;
    const selected = events.find(ev => ev.id === selectedEventId);
    if (!selected) return;
    autoOpenedEvent.current = selectedEventId;
    const now = Date.now();
    const openMs = getRegistrationOpenMs(selected);
    const closeMs = getRegistrationCloseMs(selected);
    const canRegister = ["registration_open", "in_progress", "paused"].includes(selected.status)
      && (openMs === null || openMs <= now)
      && (closeMs === null || closeMs > now);
    if (canRegister && !regs[selected.id]) openRegister(selected);
  }, [selectedEventId, loading, events, regs]);

  const submitRegistration = async () => {
    if (!dialogEvent || !user) return;
    if (!form.full_name.trim()) {
      toast({ title: "Full name is required", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    // Re-check the live event immediately before inserting. The list/dialog may
    // have been opened before the admin started the competition or changed dates.
    const { data: latestEvent, error: eventCheckError } = await supabase
      .from("general_musabaqah_events")
      .select("status,start_time,competition_date,registration_opens_at,registration_closes_at")
      .eq("id", dialogEvent.id)
      .maybeSingle();
    const now = Date.now();
     const openMs = latestEvent ? getRegistrationOpenMs(latestEvent) : null;
    const closeMs = latestEvent ? getRegistrationCloseMs(latestEvent) : null;
    const stillOpen = !eventCheckError && !!latestEvent
      && ["registration_open", "in_progress", "paused"].includes(latestEvent.status)
      && (openMs === null || openMs <= now)
      && (closeMs === null || closeMs > now);
    if (!stillOpen) {
      setSubmitting(false);
      setDialogEvent(null);
      await load(true);
      toast({ title: "Registration is closed", description: "This competition has started or its registration window has ended.", variant: "destructive" });
      return;
    }
    const { error } = await supabase.from("general_musabaqah_registrations").insert({
      event_id: dialogEvent.id,
      user_id: user.id,
      full_name: form.full_name.trim(),
      level_class: form.level_class.trim() || null,
      phone: form.phone.trim() || null,
    });
    setSubmitting(false);
    if (error) {
      if (error.code === "23505") { toast({ title: "You have already registered" }); setDialogEvent(null); load(true); return; }
      toast({ title: "Registration failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Registered — awaiting admin approval" });
    setDialogEvent(null);
    load();
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    toast({ title: "Access code copied" });
  };

  if (loading) {
    return (
      <div style={{ minHeight: "100%", background: G, display: "flex", justifyContent: "center", alignItems: "center" }}>
        <Loader2 className="animate-spin" color={GOLD} size={28} />
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100%", background: `linear-gradient(160deg, ${G} 0%, #0a1f12 60%, #050f09 100%)`, padding: "20px 16px 56px", fontFamily: "'Cairo', sans-serif" }}>
      <div style={{ maxWidth: 720, margin: "0 auto" }}>

        <div style={{ marginBottom: 20 }}>
          <h1 style={{ color: "#fff", fontSize: 22, fontWeight: 800, margin: 0 }}>{isQuranList ? "Qur’an Musabaqah" : "General Subject Musabaqah"}</h1>
          <p style={{ color: "rgba(255,255,255,0.55)", fontSize: 13, margin: "4px 0 0" }}>
            {isQuranList ? "Qur’an recitation and memorisation — live with a judge." : "Hadith, Fiqh, Tawheed and more — live oral examinations."}
          </p>
        </div>

        {events.length === 0 ? (
          <Card style={{ background: GM, border: `1px solid rgba(201,168,76,0.2)` }}>
            <CardContent className="pt-6 pb-6 text-center">
              <BookOpen size={28} color={GOLD} style={{ margin: "0 auto 10px" }} />
              <p style={{ color: "rgba(255,255,255,0.65)" }}>No Musabaqah events open right now. Check back soon.</p>
            </CardContent>
          </Card>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            {events.map(ev => {
              const reg = regs[ev.id];
              const code = codes[ev.id];
              return (
                <Card key={ev.id} style={{ background: GM, border: `1px solid ${LINE}`, borderTop: `4px solid ${GOLD}`, borderRadius: 18, overflow: "hidden" }}>
                  <CardContent className="pt-5 pb-5">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 8 }}>
                      <div>
                        <h3 style={{ color: "#fff", fontSize: 18, fontWeight: 700, margin: 0 }}>{ev.title}</h3>
                        <p style={{ color: GOLD, fontSize: 13, fontWeight: 600, margin: "2px 0 0" }}>
                          {ev.subject}{ev.topic ? ` — ${ev.topic}` : ""}
                        </p>
                      </div>
                      {ev.competition_date && (
                        <span style={{ display: "flex", alignItems: "center", gap: 4, color: GOLD, fontSize: 12, whiteSpace: "nowrap", border: `1px solid ${LINE}`, borderRadius: 999, padding: "3px 10px" }}>
                          <Calendar size={12} /> {ev.competition_date}
                        </span>
                      )}
                    </div>
                    {ev.target_level && (
                      <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 12, margin: "0 0 10px" }}>Level: {ev.target_level}</p>
                    )}
                    {(["registration_open", "registration_closed", "in_progress", "paused"].includes(ev.status)) && (
                      <div style={{ margin: "0 0 10px" }}>
                        {reg ? (
                          <EventCountdown targetMs={getCompetitionKickoffMs(ev)} prefix="Competition starts in" onDone={refresh} />
                        ) : (
                          <EventCountdown targetMs={getRegistrationCloseMs(ev)} prefix="Registration closes in" onDone={refresh} />
                        )}
                      </div>
                    )}

                    {!reg && (() => {
                      const now = Date.now();
                      const kickoffMs = getCompetitionKickoffMs(ev);
                      const openMs = getRegistrationOpenMs(ev);
                      const closeMs = getRegistrationCloseMs(ev);
                      const canRegister = ["registration_open", "in_progress", "paused"].includes(ev.status)
                        && (openMs === null || openMs <= now)
                        && (closeMs === null || closeMs > now);
                      return canRegister ? (
                        <Button onClick={() => openRegister(ev)} style={solidBtn}>
                          Register
                        </Button>
                      ) : (
                        <Badge style={{ background: "rgba(148,163,184,0.15)", color: "#94A3B8", border: "none" }}>Registration closed</Badge>
                      );
                    })()}

                    {reg?.status === "pending" && (
                      <Badge style={{ background: "rgba(251,191,36,0.15)", color: "#FBBF24", border: "none" }}>
                        <Clock3 size={11} className="mr-1" /> Awaiting admin approval
                      </Badge>
                    )}
                    {reg?.status === "rejected" && (
                      <Badge style={{ background: "rgba(248,113,113,0.15)", color: "#F87171", border: "none" }}>
                        <XCircle size={11} className="mr-1" /> Registration not approved
                      </Badge>
                    )}
                    {reg?.status === "waitlisted" && (
                      <Badge style={{ background: "rgba(251,191,36,0.15)", color: "#FBBF24", border: "none" }}>Waitlisted</Badge>
                    )}
                    {reg?.status === "disqualified" && (
                      <Badge style={{ background: "rgba(248,113,113,0.15)", color: "#F87171", border: "none" }}>Disqualified</Badge>
                    )}
                    {/* Finishing your own turn does NOT mean the competition
                        is over for everyone — results only unlock once the
                        admin finalizes the whole event (ev.status ===
                        "completed"). Until then, a finished participant
                        stays able to rejoin the live room to watch the rest
                        of the competition; only after finalization do they
                        get "View Result" instead.

                        "revealing" is the live results-announcement ceremony
                        (positions called out worst-to-best in the room,
                        right before the admin presses the final "End" /
                        conclude button). It is deliberately checked BEFORE
                        the reg-status branches below so nobody — admitted,
                        completed, whatever — gets a stale "Watch Live Class"
                        / "Enter Room" label while the ceremony is live; and
                        it is checked before ev.status === "completed" so
                        results/leaderboard never leak early. */}
                    {(reg?.status === "completed" || reg?.status === "admitted") && ev.status === "revealing" && (
                      <div style={{ display: "grid", gap: 10 }}>
                        <Badge style={{ background: "rgba(201,168,76,0.18)", color: GOLD, border: "none", width: "fit-content" }}>
                          <Trophy size={11} className="mr-1" /> Results being announced live
                        </Badge>
                        <Button onClick={() => navigate(`/musabaqah/general/${ev.id}/exam`)} style={solidBtn}>
                          Join Results Ceremony <ArrowRight size={15} className="ml-1" />
                        </Button>
                      </div>
                    )}
                    {reg?.status === "completed" && ev.status === "completed" && (
                      <Button onClick={() => navigate(`/student/musabaqah/general/${ev.id}/result`)} style={solidBtn}>
                        <CheckCircle2 size={14} className="mr-1" /> View Result
                      </Button>
                    )}
                    {reg?.status === "completed" && ev.status !== "completed" && ev.status !== "revealing" && (
                      <div style={{ display: "grid", gap: 10 }}>
                        <Badge style={{ background: "rgba(74,222,128,0.15)", color: "#4ADE80", border: "none", width: "fit-content" }}>
                          <CheckCircle2 size={11} className="mr-1" /> Your turn is done
                        </Badge>
                        <Button onClick={() => navigate(`/musabaqah/general/${ev.id}/exam`)} variant="outline" style={lineBtn}>
                          Watch Live Class <ArrowRight size={15} className="ml-1" />
                        </Button>
                      </div>
                    )}
                    {reg?.status === "admitted" && ev.status !== "revealing" && (
                      <div style={{ display: "grid", gap: 10 }}>
                        <Badge style={{ background: "rgba(74,222,128,0.15)", color: "#4ADE80", border: "none", width: "fit-content" }}>
                          <CheckCircle2 size={11} className="mr-1" /> Admitted
                        </Badge>
                        {code && (
                          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(201,168,76,0.25)", borderRadius: 10, padding: "8px 12px" }}>
                            <KeyRound size={15} color={GOLD} />
                            <span style={{ color: "#fff", fontWeight: 700, letterSpacing: 1, fontFamily: "monospace", fontSize: 14 }}>{code}</span>
                            <Button variant="ghost" size="icon" onClick={() => copyCode(code)} style={{ color: "rgba(255,255,255,0.5)", marginLeft: "auto" }}>
                              <Copy size={14} />
                            </Button>
                          </div>
                        )}
                        <Button onClick={() => navigate(`/musabaqah/general/${ev.id}/exam`)} style={solidBtn}>
                          Enter Examination Room <ArrowRight size={15} className="ml-1" />
                        </Button>
                      </div>
                    )}
                    {/* Anyone who is not competing can still come and watch a competition that is on. */}
                    {(!reg || !["admitted", "completed"].includes(reg.status)) && ["in_progress", "paused", "revealing"].includes(ev.status) && (
                      (getCompetitionKickoffMs(ev) ?? 0) > Date.now() ? (
                        <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 12, margin: "10px 0 0" }}>You can watch live when the countdown ends.</p>
                      ) : (
                        <Button onClick={() => navigate(`/musabaqah/general/${ev.id}/exam`)} style={{ ...solidBtn, marginTop: 12 }}>
                          Watch live now <ArrowRight size={15} className="ml-1" />
                        </Button>
                      )
                    )}
                  </CardContent>
                  {ev.status === "completed" && (
                    <div style={{ padding: "0 20px 16px" }}>
                      <Button
                        variant="outline"
                        onClick={() => navigate(`/student/musabaqah/general/${ev.id}/leaderboard`)}
                        style={lineBtn}
                      >
                        View Competition Leaderboard
                      </Button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

        <button type="button" onClick={() => navigate("/musabaqah/general/leaderboard")}
          style={{ marginTop: 18, width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", border: "1px solid rgba(201,168,76,0.25)", borderRadius: 14, background: "rgba(255,255,255,0.03)", padding: "13px 16px", color: "rgba(255,255,255,0.8)", fontSize: 14 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 8 }}><Trophy size={17} color={GOLD}/> Hall of Fame</span>
          <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 12 }}>Past results ›</span>
        </button>

      {/* ── Registration dialog ───────────────────────────────────────── */}
      <Dialog open={!!dialogEvent} onOpenChange={(o) => !o && setDialogEvent(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Register — {dialogEvent?.title}</DialogTitle>
          </DialogHeader>
          {dialogEvent?.instructions && (
            <p style={{ fontSize: 13, color: "#6b7280", background: "#f9fafb", padding: 10, borderRadius: 8 }}>
              {dialogEvent.instructions}
            </p>
          )}
          <div style={{ display: "grid", gap: 12 }}>
            <div>
              <Label style={{ fontSize: 12, marginBottom: 4, display: "block" }}>Full Name *</Label>
              <Input value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} />
            </div>
            <div>
              <Label style={{ fontSize: 12, marginBottom: 4, display: "block" }}>Level / Class</Label>
              <select value={form.level_class} onChange={e => setForm({ ...form, level_class: e.target.value })}
                className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring">
                <option value="">Select level / class</option>
                <option value="Foundation">Foundation</option>
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
            <div>
              <Label style={{ fontSize: 12, marginBottom: 4, display: "block" }}>Phone (optional)</Label>
              <Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogEvent(null)}>Cancel</Button>
            <Button onClick={submitRegistration} disabled={submitting} style={{ background: G, color: "#fff" }}>
              {submitting ? <Loader2 size={16} className="animate-spin mr-1" /> : null}
              Submit Registration
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}