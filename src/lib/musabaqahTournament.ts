/*
  src/lib/musabaqahTournament.ts
  ─────────────────────────────────────────────────────────────
  Rounds for BOTH the Qur'an and the General Subject Musabaqah.

  A competition is either ONE round, or a knockout "road to the final", like
  football:  Preliminary (everyone) → Semi-final (top N) → Final (top M, with a
  countdown before it starts).

  Nothing new is needed in the database:
    • settings  → general_musabaqah_events.category_targets.tournament
    • live data → general_musabaqah_events.category_targets.live
      (who is in each round, finished turns, public standings, final ranking).
      Spectators can read the event row, so they see all of it in real time.

  Rounds own STAGES in order: round 1 owns the first `stage_count` stages, round 2
  the next ones, and so on. A contestant answers one question per stage.
*/

export type Round = {
  key: string;
  name: string;
  /** How many stages (questions per contestant) belong to this round. */
  stage_count: number;
  /** How many contestants go through to the next round. null on the last round. */
  advance: number | null;
  /** Big countdown shown to everyone before the round starts (0 = none). */
  countdown_seconds: number;
  /** Optional date & time (ISO) this round is scheduled for — e.g. a final held on another day. */
  starts_at: string | null;
};

export type TournamentSettings = {
  version: 1;
  rounds: Round[];
  /** true: points add up over the rounds. false: every round starts again from zero. */
  carry_scores: boolean;
};

export type PublicStanding = { id: string; name: string; total: number; rounds: number[] };

export type RankedEntry = { id: string; name: string; score: number; round_reached: number };

export type RoundResult = { id: string; name: string; score: number; advanced: boolean };

export type TournamentLive = {
  round: number;
  /** round index (as string) → participant ids competing in it */
  fields: Record<string, string[]>;
  /** "scheduled" = between rounds: the next round waits for its date & time (event is on a break). */
  phase: "turns" | "countdown" | "scheduled";
  countdown_ends_at: string | null;
  countdown_seconds: number;
  scheduled_at: string | null;
  /** round index (as string) → how that round ended (who went through, who did not) */
  round_results: Record<string, RoundResult[]>;
  /** round index (as string) → participant ids who finished their turn in it */
  done: Record<string, string[]>;
  standings: PublicStanding[];
  final_ranking: RankedEntry[] | null;
  updated_at: string | null;
  /** Between two knockout rounds: first the leaderboard of the finished round, then the fixtures. */
  interlude: { from: number; step: "results" | "fixtures" } | null;
};

export const EMPTY_LIVE: TournamentLive = {
  round: 0, fields: {}, phase: "turns", countdown_ends_at: null, countdown_seconds: 0,
  scheduled_at: null, round_results: {}, done: {}, standings: [], final_ranking: null, updated_at: null,
  interlude: null,
};

export const DEFAULT_TOURNAMENT = (stageCount: number): TournamentSettings => ({
  version: 1, carry_scores: true,
  rounds: [{ key: "r1", name: "Competition", stage_count: Math.max(1, stageCount), advance: null, countdown_seconds: 0, starts_at: null }],
});

export type TournamentPreset = "single" | "final" | "semi";

export const PRESET_LABEL: Record<TournamentPreset, { title: string; hint: string }> = {
  single: { title: "One round", hint: "Everyone answers once and the best score wins." },
  final: { title: "Preliminary → Final", hint: "The best contestants go through to a final." },
  semi: { title: "Preliminary → Semi → Final", hint: "The field narrows twice before the final." },
};

/** Spreads `stageCount` stages over the rounds (earlier rounds get fewer, the final keeps the rest). */
export function applyPreset(preset: TournamentPreset, stageCount: number, prev?: TournamentSettings): TournamentSettings {
  const n = Math.max(1, stageCount);
  const carry = prev?.carry_scores ?? true;
  if (preset === "single") return { version: 1, carry_scores: carry, rounds: [{ key: "r1", name: "Competition", stage_count: n, advance: null, countdown_seconds: 0, starts_at: null }] };
  const names = preset === "final" ? ["Preliminary", "Final"] : ["Preliminary", "Semi-final", "Final"];
  const adv = preset === "final" ? [8] : [16, 4];
  const k = names.length;
  const counts = new Array(k).fill(1);
  let left = Math.max(0, n - k);
  for (let i = 0; left > 0; i = (i + 1) % k, left -= 1) counts[i] += 1;
  return {
    version: 1, carry_scores: carry,
    rounds: names.map((name, i) => ({
      key: `r${i + 1}`, name, stage_count: counts[i],
      advance: i < k - 1 ? (prev?.rounds[i]?.advance ?? adv[i]) : null,
      countdown_seconds: i === 0 ? 0 : 60,
      starts_at: prev?.rounds[i]?.starts_at ?? null,
    })),
  };
}

export function presetOf(t: TournamentSettings): TournamentPreset {
  return t.rounds.length >= 3 ? "semi" : t.rounds.length === 2 ? "final" : "single";
}

/** Returns an error message, or null when the rounds fit the stages. */
export function validateTournament(t: TournamentSettings, stageCount: number): string | null {
  if (!t.rounds.length) return "Add at least one round.";
  if (t.rounds.some(r => !r.name.trim())) return "Every round needs a name.";
  if (t.rounds.some(r => r.stage_count < 1)) return "Every round needs at least one stage.";
  const total = t.rounds.reduce((s, r) => s + r.stage_count, 0);
  if (total !== stageCount) return `The rounds use ${total} stage${total === 1 ? "" : "s"} but the competition has ${stageCount}.`;
  for (let i = 0; i < t.rounds.length - 1; i++) {
    const a = t.rounds[i].advance;
    if (!a || a < 1) return `Say how many contestants go through from ${t.rounds[i].name}.`;
    if (i > 0 && a >= (t.rounds[i - 1].advance || 0)) return `${t.rounds[i].name} must let fewer through than ${t.rounds[i - 1].name}.`;
  }
  return null;
}

/** Keeps the rounds consistent when the number of stages changes. */
export function fitToStages(t: TournamentSettings, stageCount: number): TournamentSettings {
  const total = t.rounds.reduce((s, r) => s + r.stage_count, 0);
  if (total === stageCount) return t;
  return applyPreset(presetOf(t), Math.max(stageCount, t.rounds.length), t);
}

export function readTournament(event: any): TournamentSettings | null {
  const raw = event?.category_targets?.tournament;
  if (!raw || !Array.isArray(raw.rounds) || !raw.rounds.length) return null;
  return {
    version: 1,
    carry_scores: raw.carry_scores !== false,
    rounds: raw.rounds.map((r: any, i: number) => ({
      key: r.key || `r${i + 1}`, name: String(r.name || `Round ${i + 1}`),
      stage_count: Math.max(1, Number(r.stage_count) || 1),
      advance: i < raw.rounds.length - 1 ? Math.max(1, Number(r.advance) || 1) : null,
      countdown_seconds: Math.max(0, Number(r.countdown_seconds) || 0),
      starts_at: r.starts_at || null,
    })),
  };
}

/** Older competitions have no rounds: treat them as one round over every stage. */
export function tournamentFor(event: any, stageCount: number): TournamentSettings {
  return readTournament(event) || DEFAULT_TOURNAMENT(stageCount);
}

export function readLive(event: any): TournamentLive {
  const raw = event?.category_targets?.live;
  if (!raw || typeof raw !== "object") return { ...EMPTY_LIVE };
  return { ...EMPTY_LIVE, ...raw, fields: raw.fields || {}, done: raw.done || {}, standings: raw.standings || [], round_results: raw.round_results || {} };
}

/** Index of the round that owns the stage at `stageIndex` (0-based, in stage order). */
export function roundOfStage(t: TournamentSettings, stageIndex: number): number {
  let end = 0;
  for (let i = 0; i < t.rounds.length; i++) {
    end += t.rounds[i].stage_count;
    if (stageIndex < end) return i;
  }
  return t.rounds.length - 1;
}

/** [first, lastExclusive) stage indexes of a round. */
export function stageRange(t: TournamentSettings, round: number): [number, number] {
  let start = 0;
  for (let i = 0; i < round; i++) start += t.rounds[i].stage_count;
  return [start, start + (t.rounds[round]?.stage_count || 0)];
}

type AnswerRow = { participant_id: string; question_id: string; status: string; general_musabaqah_scores?: { score: number }[] | null };

/** Points each participant earned in each round, from their marked answers. */
export function roundScores(
  t: TournamentSettings,
  stageIdsInOrder: string[],
  questionStage: Record<string, string | null>,
  answers: AnswerRow[],
): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  const stageIndex = new Map(stageIdsInOrder.map((id, i) => [id, i]));
  answers.forEach(a => {
    if (a.status !== "marked") return;
    const sid = questionStage[a.question_id];
    const idx = sid ? stageIndex.get(sid) : undefined;
    if (idx === undefined) return;
    const r = roundOfStage(t, idx);
    const pts = (a.general_musabaqah_scores || []).reduce((s, x) => s + Number(x.score || 0), 0);
    (out[a.participant_id] ||= new Array(t.rounds.length).fill(0))[r] += pts;
  });
  return out;
}

/** Number of stages a participant has finished (marked) inside a round. */
export function stagesDoneInRound(
  t: TournamentSettings, round: number, stageIdsInOrder: string[],
  questionStage: Record<string, string | null>, answers: AnswerRow[], participantId: string,
  skippedStageIds: string[] = [],
): number {
  const [from, to] = stageRange(t, round);
  const ids = new Set(stageIdsInOrder.slice(from, to));
  const seen = new Set<string>(skippedStageIds.filter(id => ids.has(id)));
  answers.forEach(a => {
    if (a.participant_id !== participantId || a.status !== "marked") return;
    const sid = questionStage[a.question_id];
    if (sid && ids.has(sid)) seen.add(sid);
  });
  return seen.size;
}

/** The score used to compare contestants inside a round. */
export function scoreInRound(t: TournamentSettings, rs: number[] | undefined, total: number, round: number): number {
  if (t.carry_scores) return total;
  return rs?.[round] ?? 0;
}

export function rankIds<T extends { id: string }>(list: T[], score: (x: T) => number): T[] {
  return list.slice().sort((a, b) => score(b) - score(a));
}

/** Who should go through: the top `n`, plus anyone tied with the last place. */
export function suggestAdvancers<T extends { id: string }>(ranked: T[], score: (x: T) => number, n: number) {
  if (ranked.length <= n) return { ids: ranked.map(x => x.id), tie: 0 };
  const cut = score(ranked[n - 1]);
  const ids = ranked.filter((x, i) => i < n || score(x) === cut).map(x => x.id);
  return { ids, tie: ids.length - n };
}

/** Final order: deepest round reached first, then the score in that round. */
export function buildFinalRanking(
  t: TournamentSettings,
  fields: Record<string, string[]>,
  people: { id: string; name: string; total: number }[],
  rs: Record<string, number[]>,
): RankedEntry[] {
  const reached = (id: string) => {
    let r = 0;
    t.rounds.forEach((_, i) => { if ((fields[String(i)] || []).includes(id)) r = i; });
    return r;
  };
  const entries = people.map(p => {
    const rr = reached(p.id);
    return { id: p.id, name: p.name, round_reached: rr, score: t.carry_scores ? p.total : (rs[p.id]?.[rr] ?? 0), total: p.total };
  });
  entries.sort((a, b) => b.round_reached - a.round_reached || b.score - a.score || b.total - a.total);
  return entries.map(({ total: _t, ...e }) => e);
}

export const remainingSeconds = (endsAt: string | null, offsetMs: number, nowMs = Date.now()) =>
  endsAt ? Math.max(0, Math.ceil((new Date(endsAt).getTime() - (nowMs + offsetMs)) / 1000)) : 0;
