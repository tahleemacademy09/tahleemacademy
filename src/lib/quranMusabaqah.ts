/*
  src/lib/quranMusabaqah.ts
  ─────────────────────────────────────────────────────────────
  The Qur'an Musabaqah now runs on the SAME live room as every other subject
  (src/pages/GeneralMusabaqahExamRoom.tsx). This file holds the only things that
  are specific to the Qur'an:

    • the pre-live settings (stored inside general_musabaqah_events.category_targets
      under the key "quran", so no database migration is needed)
    • building the verse pool for the chosen scope (juz / surah range)
    • turning that pool into recitation / continuation questions
    • the mistake → score suggestion used in the live room

  A Qur'an event is recognised by its subject being "Quran" (the general lists filter on
  subject ILIKE '%quran%'), so Qur'an events never mix into the general-subject lists.
*/

export type QuranStageType = "continuation" | "recitation" | "tajweed";

export type QuranScope =
  | { kind: "juz"; juz: number[] }
  | { kind: "range"; surah: number; from: number; to: number };

export type QuranSettings = {
  version: 1;
  scope: QuranScope;
  /** One entry per stage, in order. */
  stage_types: QuranStageType[];
  /** Question numbers offered to the reciter in each stage (they answer ONE). */
  tiles_per_stage: number;
  /** Marks for one recitation question. */
  marks_per_question: number;
  /** Seconds the reciter gets per question. */
  seconds_per_question: number;
  /** Marks lost for each minor mistake (judge-only counter). */
  minor_penalty: number;
  /** Marks lost for each major mistake (flashes on every screen). */
  major_penalty: number;
  /** Lines for tajweed / waqf stages, one question per line. */
  tajweed_questions: string[];
};

export const QURAN_SUBJECT = "Quran";

export const DEFAULT_QURAN_SETTINGS: QuranSettings = {
  version: 1,
  scope: { kind: "juz", juz: [30] },
  stage_types: ["continuation", "recitation", "recitation"],
  tiles_per_stage: 10,
  marks_per_question: 10,
  seconds_per_question: 120,
  minor_penalty: 1,
  major_penalty: 2,
  tajweed_questions: [],
};

export const STAGE_TYPE_LABEL: Record<QuranStageType, { title: string; hint: string }> = {
  continuation: { title: "Continue the verse", hint: "The first words are shown, the reciter completes the ayah." },
  recitation: { title: "Recite the ayah", hint: "The surah and ayah number are shown, the reciter recites it from memory." },
  tajweed: { title: "Tajweed & waqf questions", hint: "You write the questions; the judge marks each one." },
};

/** Read the Qur'an settings off an event row (null when it is not a Qur'an event). */
export function readQuranSettings(event: any): QuranSettings | null {
  const raw = event?.category_targets?.quran;
  if (!raw || typeof raw !== "object") return null;
  return { ...DEFAULT_QURAN_SETTINGS, ...raw };
}

export function isQuranEvent(event: any): boolean {
  if (!event) return false;
  if (readQuranSettings(event)) return true;
  return /quran/i.test(String(event.subject || ""));
}

export function describeScope(scope: QuranScope): string {
  if (scope.kind === "juz") {
    const j = [...scope.juz].sort((a, b) => a - b);
    return j.length === 1 ? `Juz ${j[0]}` : `Juz ${j.join(", ")}`;
  }
  return `Surah ${scope.surah}, ayah ${scope.from}–${scope.to}`;
}

/** Marks lost so far, and the score the judge is offered. Whole marks only. */
export function suggestQuranScore(marks: number, major: number, minor: number, s: Pick<QuranSettings, "major_penalty" | "minor_penalty">) {
  const lost = major * s.major_penalty + minor * s.minor_penalty;
  return { lost, score: Math.max(0, Math.min(marks, Math.floor(marks - lost))) };
}

/* ── Verse pool ───────────────────────────────────────────────────────── */
export type PoolAyah = { surah: number; surahEn: string; surahAr: string; ayah: number; text: string };

const API = "https://api.alquran.cloud/v1";

// alquran.cloud prepends the basmalah (4 words) to ayah 1 of every surah except 1 and 9.
function clean(text: string, surah: number, ayah: number): string {
  let t = text;
  if (ayah === 1 && surah !== 1 && surah !== 9) t = t.split(" ").slice(4).join(" ");
  return t.trim();
}

export async function fetchQuranPool(scope: QuranScope): Promise<PoolAyah[]> {
  const out: PoolAyah[] = [];
  if (scope.kind === "juz") {
    const results = await Promise.all(scope.juz.map(async (j) => {
      const r = await fetch(`${API}/juz/${j}/quran-uthmani`);
      const d = await r.json();
      if (d?.code !== 200) throw new Error(`Could not load Juz ${j}`);
      return d.data.ayahs as any[];
    }));
    results.flat().forEach((a) => out.push({
      surah: a.surah.number, surahEn: a.surah.englishName, surahAr: a.surah.name,
      ayah: a.numberInSurah, text: clean(a.text, a.surah.number, a.numberInSurah),
    }));
  } else {
    const r = await fetch(`${API}/surah/${scope.surah}/quran-uthmani`);
    const d = await r.json();
    if (d?.code !== 200) throw new Error("Could not load the surah");
    (d.data.ayahs as any[])
      .filter((a) => a.numberInSurah >= scope.from && a.numberInSurah <= scope.to)
      .forEach((a) => out.push({
        surah: d.data.number, surahEn: d.data.englishName, surahAr: d.data.name,
        ayah: a.numberInSurah, text: clean(a.text, d.data.number, a.numberInSurah),
      }));
  }
  return out.filter((a) => a.text.length > 0);
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Build question rows for one recitation / continuation stage. `used` is shared across
 * stages so the same ayah is never offered twice in the competition.
 * Returns fewer rows than asked when the scope is too small — the caller shows a warning.
 */
export function buildQuranQuestionRows(opts: {
  eventId: string; stageId: string; type: "continuation" | "recitation";
  pool: PoolAyah[]; tiles: number; marks: number; used: Set<string>;
}) {
  const { eventId, stageId, type, pool, tiles, marks, used } = opts;
  const minWords = type === "continuation" ? 4 : 1;
  const candidates = shuffle(pool.filter((a) => !used.has(`${a.surah}:${a.ayah}`) && a.text.split(" ").length >= minWords));
  const picked = candidates.slice(0, tiles);
  picked.forEach((a) => used.add(`${a.surah}:${a.ayah}`));
  return picked.map((a) => {
    const words = a.text.split(" ");
    const opening = words.slice(0, Math.min(4, Math.max(1, words.length - 1))).join(" ");
    const cont = type === "continuation";
    return {
      event_id: eventId, stage_id: stageId, category: "memorization",
      question_type: type,
      question_text: cont
        ? `Continue the recitation — Surah ${a.surahEn}, ayah ${a.ayah}`
        : `Recite Surah ${a.surahEn}, ayah ${a.ayah}`,
      question_text_ar: cont ? `${opening} …` : `سورة ${a.surahAr} — الآية ${a.ayah}`,
      expected_answer: a.text, source_reference: `${a.surah}:${a.ayah}`,
      marks, difficulty: "medium", status: "approved",
    };
  });
}

export function buildTajweedQuestionRows(opts: { eventId: string; stageId: string; lines: string[]; marks: number; tiles: number }) {
  return opts.lines.slice(0, Math.max(opts.tiles, opts.lines.length)).map((line) => ({
    event_id: opts.eventId, stage_id: opts.stageId, category: "memorization",
    question_type: "oral", question_text: line, question_text_ar: null,
    expected_answer: null, source_reference: null,
    marks: opts.marks, difficulty: "medium", status: "approved",
  }));
}
