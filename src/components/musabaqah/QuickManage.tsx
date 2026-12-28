// Simple in-place editors for the three readiness rows of a competition.
import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import type { TournamentSettings } from "@/lib/musabaqahTournament";

export type QuickSection = "questions" | "judges" | "reciters";

const FIELD = "w-full rounded-xl border border-white/15 bg-white/[.06] px-3 py-2 text-sm text-white outline-none focus:border-[#4ade80]/70";
const BTN = "rounded-lg bg-[#4ade80] px-3 py-1.5 text-xs font-extrabold text-[#0f2d1f] disabled:opacity-40";
const ROW = "flex items-center gap-2 rounded-lg bg-black/20 px-3 py-2 text-[13px] text-white";

export default function QuickManage({ eventId, section, isLive, tournament, onChange }: {
  eventId: string; section: QuickSection; isLive: boolean; tournament: TournamentSettings | null; onChange: () => void;
}) {
  const { toast } = useToast();
  const [rows, setRows] = useState<any[] | null>(null);
  const [extra, setExtra] = useState<any[]>([]); // staff to add, or registrations waiting
  const [pick, setPick] = useState("");
  const [open, setOpen] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeRound, setActiveRound] = useState(0);

  const fail = useCallback((message: string) => toast({ title: "Something went wrong", description: message, variant: "destructive" }), [toast]);

  const load = useCallback(async () => {
    const [main, second] = await Promise.all(
      section === "questions" ? [
        supabase.from("general_musabaqah_questions").select("id,question_text,question_text_ar,source_reference,stage_id,general_musabaqah_stages(name,stage_order)").eq("event_id", eventId).eq("status", "approved").order("created_at"),
        Promise.resolve({ data: [], error: null }),
      ] : section === "judges" ? [
        supabase.from("general_musabaqah_judges").select("id,user_id,judge_name").eq("event_id", eventId).order("created_at"),
        supabase.from("profiles").select("user_id,full_name,email").in("role", ["admin", "teacher"]).order("full_name"),
      ] : [
        supabase.from("general_musabaqah_participants").select("id,participant_name,status").eq("event_id", eventId).order("created_at"),
        supabase.from("general_musabaqah_registrations").select("id,full_name").eq("event_id", eventId).in("status", ["pending", "waitlisted"]).order("created_at"),
      ],
    ) as any[];
    if (main.error || second.error) fail((main.error || second.error).message);
    const list = main.data || [];
    if (section === "questions") list.sort((a: any, b: any) => (a.general_musabaqah_stages?.stage_order ?? 99) - (b.general_musabaqah_stages?.stage_order ?? 99));
    setRows(list);
    setExtra(second.data || []);
  }, [eventId, section, fail]);

  useEffect(() => { load(); }, [load]);

  const run = async (request: PromiseLike<{ error: any }>) => {
    setBusy(true);
    const { error } = await request;
    setBusy(false);
    if (error) { fail(error.message); return false; }
    await load(); onChange();
    return true;
  };

  if (!rows) return <div className="flex justify-center py-3"><Loader2 size={18} className="animate-spin text-[#4ade80]" /></div>;

  if (section === "questions") {
    const rounds = tournament?.rounds?.length ? tournament.rounds : [{ key: "round-1", name: "Round 1", stage_count: Number.MAX_SAFE_INTEGER }];
    const stageOrder = (q: any) => Number(q.general_musabaqah_stages?.stage_order ?? 0);
    const roundRanges: Array<{ from: number; to: number }> = [];
    let stageCursor = 0;
    rounds.forEach((r: any) => {
      const from = stageCursor;
      stageCursor += Number(r.stage_count || 0);
      roundRanges.push({ from, to: stageCursor });
    });
    const roundQuestions = rows.filter((q) => {
      const order = stageOrder(q);
      const index = order > 0 ? order - 1 : 0;
      const range = roundRanges[activeRound] || roundRanges[0];
      return !!range && index >= range.from && index < range.to;
    });
    return (
    <div className="mt-2">
      <div role="tablist" aria-label="Question rounds" className="mb-2 flex gap-1.5 overflow-x-auto">
        {rounds.map((r: any, i: number) => {
          const count = rows.filter((q) => {
            const order = stageOrder(q); const index = order > 0 ? order - 1 : 0;
            const range = roundRanges[i]; return !!range && index >= range.from && index < range.to;
          }).length;
          return <button key={r.key || i} type="button" role="tab" aria-selected={activeRound === i}
            onClick={() => setActiveRound(i)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold ${activeRound === i ? "border-emerald-300 bg-emerald-400/20 text-emerald-100" : "border-white/10 bg-white/5 text-white/60"}`}>
            {r.name} <span className="ml-1 opacity-70">({count})</span>
          </button>;
        })}
      </div>
      <ul className="grid max-h-[55vh] gap-1.5 overflow-y-auto">
      {roundQuestions.length === 0 && <li className={ROW}>No approved questions in this round yet.</li>}
      {roundQuestions.map((q) => (
        <li key={q.id} className="rounded-lg bg-black/20 px-3 py-2 text-white">
          <p className="text-[10px] text-white/45">{q.general_musabaqah_stages?.name || "No stage"}{q.source_reference ? ` · ${q.source_reference}` : ""}</p>
          {open?.id === q.id ? (
            <>
              <textarea dir="auto" rows={3} className={FIELD} value={open.text} onChange={(e) => setOpen({ id: q.id, text: e.target.value })} />
              <div className="mt-1.5 flex gap-2">
                <button type="button" className={BTN} disabled={busy || !open.text.trim()} onClick={async () => {
                  const patch = q.question_text_ar ? { question_text_ar: open.text.trim() } : { question_text: open.text.trim() };
                  if (await run(supabase.from("general_musabaqah_questions").update(patch).eq("id", q.id))) setOpen(null);
                }}>Save</button>
                <button type="button" className="text-xs font-bold text-white/60" onClick={() => setOpen(null)}>Cancel</button>
              </div>
            </>
          ) : (
            <div className="flex items-start gap-2">
              <button type="button" dir="auto" className="min-w-0 flex-1 text-start text-[13px]" onClick={() => setOpen({ id: q.id, text: q.question_text_ar || q.question_text || "" })}>
                {q.question_text_ar || q.question_text}
              </button>
              {!isLive && (
                <button type="button" aria-label="Delete question" disabled={busy} className="text-white/45" onClick={() => {
                  if (window.confirm("Delete this question?")) run(supabase.from("general_musabaqah_questions").delete().eq("id", q.id));
                }}><Trash2 size={15} /></button>
              )}
            </div>
          )}
        </li>
      ))}
      </ul>
    </div>
    );
  }

  if (section === "judges") {
    const free = extra.filter((p) => !rows.some((j) => j.user_id === p.user_id));
    return (
      <div className="mt-2 grid gap-1.5">
        {rows.map((j) => (
          <div key={j.id} className={ROW}>
            <span className="min-w-0 flex-1 truncate">{j.judge_name}</span>
            <button type="button" aria-label={`Remove ${j.judge_name}`} disabled={busy} className="text-white/45" onClick={() => {
              if (window.confirm(`Remove ${j.judge_name} as judge?`)) run(supabase.from("general_musabaqah_judges").delete().eq("id", j.id));
            }}><Trash2 size={15} /></button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <select className={FIELD} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="" style={{ color: "#000" }}>Choose a teacher or admin</option>
            {free.map((p) => <option key={p.user_id} value={p.user_id} style={{ color: "#000" }}>{p.full_name || p.email}</option>)}
          </select>
          <button type="button" className={BTN} disabled={busy || !pick} onClick={async () => {
            const p = free.find((x) => x.user_id === pick);
            if (p && await run(supabase.from("general_musabaqah_judges").insert({
              event_id: eventId, user_id: p.user_id, judge_name: p.full_name || p.email || "Judge",
              judge_role: "lead", categories_assigned: [], weight: 1, can_finalize: true,
            }))) setPick("");
          }}>Add</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 grid gap-1.5">
      {rows.length === 0 && extra.length === 0 && <div className={ROW}>No reciters yet.</div>}
      {rows.map((p) => (
        <div key={p.id} className={ROW}>
          <span className="min-w-0 flex-1 truncate">{p.participant_name}</span>
          <span className="text-[11px] text-white/50">{String(p.status).replace(/_/g, " ")}</span>
        </div>
      ))}
      {extra.map((r) => (
        <div key={r.id} className={ROW}>
          <span className="min-w-0 flex-1 truncate">{r.full_name}</span>
          <button type="button" className={BTN} disabled={busy}
            onClick={() => run(supabase.rpc("admit_general_musabaqah_registration", { p_registration_id: r.id }))}>Admit</button>
        </div>
      ))}
    </div>
  );
}
