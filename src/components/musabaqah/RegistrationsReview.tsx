/*
  src/components/musabaqah/RegistrationsReview.tsx
  ─────────────────────────────────────────────────────────────
  One screen for reviewing the people who registered for a competition.
  Used by BOTH the Qur'an and the General Subject Musabaqah so that
  "Review registrations" always stays inside the competition's own area
  (it used to jump from a Qur'an event into the general-subject editor).

    /musabaqah/quran/:id/registrations
    /musabaqah/general/:id/registrations
*/
import { useCached } from "@/lib/useCached";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CircleAlert, Loader2, Phone, UserCheck, UserX, Users, Clock3 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  MusabaqahShell, MusabaqahHeader, MusabaqahButton, MusabaqahEmpty, MusabaqahPill,
} from "@/components/musabaqah/MusabaqahKit";

type Reg = {
  id: string; full_name: string; level_class: string | null; phone: string | null;
  status: string; created_at: string; additional_info: any;
};

const TABS = [
  { key: "pending", label: "Waiting", statuses: ["pending"] },
  { key: "waitlisted", label: "Waitlist", statuses: ["waitlisted"] },
  { key: "admitted", label: "Admitted", statuses: ["admitted"] },
  { key: "rejected", label: "Rejected", statuses: ["rejected", "withdrawn", "cancelled"] },
] as const;

const TONE: Record<string, "draft" | "open" | "live" | "done" | "warn" | "danger"> = {
  pending: "warn", waitlisted: "draft", admitted: "live", rejected: "danger", withdrawn: "draft", cancelled: "draft",
};

export default function RegistrationsReview({
  eventId, accent, kindLabel, backPath, backLabel, arabic,
}: {
  eventId: string;
  accent: string;
  kindLabel: string;      // e.g. "Qur’an Musābaqah"
  backPath: string;       // where "back" goes (the competition's own page)
  backLabel: string;
  arabic: string;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [event, setEvent] = useCached<any>(`review:ev:${eventId}`, null);
  const [regs, setRegs] = useCached<Reg[] | null>(`review:regs:${eventId}`, null);
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("pending");
  const [acting, setActing] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);

  const load = useCallback(async () => {
    const [{ data: ev }, { data, error }] = await Promise.all([
      supabase.from("general_musabaqah_events").select("id,title,subject").eq("id", eventId).maybeSingle(),
      supabase.from("general_musabaqah_registrations")
        .select("id,full_name,level_class,phone,status,created_at,additional_info")
        .eq("event_id", eventId).order("created_at", { ascending: true }),
    ]);
    setEvent(ev);
    if (error) toast({ title: "Could not load registrations", description: error.message, variant: "destructive" });
    setRegs((data as Reg[]) || []);
  }, [eventId, toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const ch = supabase.channel(`reg-review-${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_registrations", filter: `event_id=eq.${eventId}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [eventId, load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    TABS.forEach(t => { c[t.key] = (regs || []).filter(r => (t.statuses as readonly string[]).includes(r.status)).length; });
    return c;
  }, [regs]);

  const visible = useMemo(() => {
    const t = TABS.find(x => x.key === tab)!;
    return (regs || []).filter(r => (t.statuses as readonly string[]).includes(r.status));
  }, [regs, tab]);

  // Land on the first tab that has people in it.
  useEffect(() => {
    if (!regs) return;
    if (counts[tab] === 0) {
      const first = TABS.find(t => counts[t.key] > 0);
      if (first) setTab(first.key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regs]);

  const admit = async (r: Reg, quiet = false) => {
    setActing(r.id);
    const { data, error } = await supabase.rpc("admit_general_musabaqah_registration", { p_registration_id: r.id });
    setActing(null);
    if (error) {
      if (!quiet) toast({ title: "Could not admit", description: error.message, variant: "destructive" });
      return false;
    }
    if (!quiet) {
      const a = data as { participant_name?: string; access_code?: string } | null;
      toast({ title: `${a?.participant_name || r.full_name} admitted`, description: a?.access_code ? `Access code: ${a.access_code}` : undefined });
    }
    return true;
  };

  const setStatus = async (r: Reg, status: "waitlisted" | "rejected") => {
    setActing(r.id);
    const { error } = await supabase.from("general_musabaqah_registrations")
      .update({ status, reviewed_by: user?.id ?? null, reviewed_at: new Date().toISOString() }).eq("id", r.id);
    setActing(null);
    if (error) { toast({ title: "Update failed", description: error.message, variant: "destructive" }); return; }
    toast({ title: `${r.full_name} ${status === "rejected" ? "rejected" : "waitlisted"}` });
    load();
  };

  const admitAll = async () => {
    const list = (regs || []).filter(r => r.status === "pending" || r.status === "waitlisted");
    if (!list.length) return;
    if (!window.confirm(`Admit all ${list.length} waiting student(s)?`)) return;
    setBulk(true);
    let failed = 0;
    for (const r of list) { if (!(await admit(r, true))) failed += 1; }
    setBulk(false);
    toast({ title: failed ? `Admitted ${list.length - failed}, ${failed} failed` : `Admitted ${list.length} student(s)`, variant: failed ? "destructive" : undefined });
    load();
  };

  const waiting = counts.pending + counts.waitlisted;

  return (
    <MusabaqahShell>
      <MusabaqahHeader title="Registrations" arabic={arabic} accent={accent} icon={<Users size={30} />}
        subtitle={event ? `${kindLabel} · ${event.title}` : kindLabel}
        onBack={() => navigate(backPath)} backLabel={backLabel} />

      {regs === null ? (
        <div className="flex justify-center py-16"><Loader2 className="animate-spin" color={accent} /></div>
      ) : (
        <>
          <div className="mb-4 flex w-full gap-1 overflow-x-auto rounded-xl border border-white/10 bg-black/15 p-1">
            {TABS.map(t => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
                className="min-w-0 flex-1 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-extrabold transition-colors"
                style={{ background: tab === t.key ? accent : "transparent", color: tab === t.key ? "#0f2d1f" : "rgba(255,255,255,.65)" }}>
                {t.label} · {counts[t.key]}
              </button>
            ))}
          </div>

          {waiting > 0 && (
            <div className="mb-4">
              <MusabaqahButton variant="primary" accent={accent} disabled={bulk} onClick={admitAll}>
                {bulk ? <Loader2 size={16} className="animate-spin" /> : <UserCheck size={16} />} Admit all waiting ({waiting})
              </MusabaqahButton>
            </div>
          )}

          {visible.length === 0 ? (
            <MusabaqahEmpty title={regs.length === 0 ? "No one has registered yet" : "Nobody here"}
              hint={regs.length === 0 ? "Students register from the competition page once registration is open." : "Try another tab."} />
          ) : (
            <ul className="grid gap-3">
              {visible.map(r => (
                <li key={r.id} className="rounded-2xl border p-4" style={{ background: "rgba(22,61,40,.55)", borderColor: accent + "33" }}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-extrabold text-white">{r.full_name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-white/55">
                        {r.level_class && <span>{r.level_class}</span>}
                        <span className="inline-flex items-center gap-1"><Phone size={11} />{r.phone || "No phone"}</span>
                        <span className="inline-flex items-center gap-1"><Clock3 size={11} />{new Date(r.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
                      </p>
                    </div>
                    <MusabaqahPill label={r.status[0].toUpperCase() + r.status.slice(1)} tone={TONE[r.status] || "draft"} />
                  </div>

                  {(r.status === "pending" || r.status === "waitlisted") && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <MusabaqahButton variant="primary" accent={accent} grow={false} disabled={acting === r.id || bulk}
                        onClick={async () => { if (await admit(r)) load(); }}>
                        {acting === r.id ? <Loader2 size={15} className="animate-spin" /> : <UserCheck size={15} />} Approve &amp; admit
                      </MusabaqahButton>
                      {r.status === "pending" && (
                        <MusabaqahButton variant="secondary" accent={accent} grow={false} disabled={acting === r.id || bulk} onClick={() => setStatus(r, "waitlisted")}>
                          Waitlist
                        </MusabaqahButton>
                      )}
                      <MusabaqahButton variant="secondary" accent="#f87171" grow={false} disabled={acting === r.id || bulk} onClick={() => setStatus(r, "rejected")}>
                        <UserX size={15} /> Reject
                      </MusabaqahButton>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <p className="mt-5 flex items-start gap-2 text-[11px] leading-relaxed text-white/45">
            <CircleAlert size={13} className="mt-0.5 shrink-0" />
            Admitted students receive an access code and are taken into the live room automatically when you go live.
          </p>
        </>
      )}
    </MusabaqahShell>
  );
}
