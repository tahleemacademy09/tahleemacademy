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

export type QuranScope = {
  kind: "mixed";
  juz: number[];
  pages: number[];
  hizbs: number[];
  ranges: { surah: number; from: number; to: number }[];
};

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
  scope: { kind: "mixed", juz: [30], pages: [], hizbs: [], ranges: [] },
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
  const incoming = raw.scope || DEFAULT_QURAN_SETTINGS.scope;
  const scope: QuranScope = incoming.kind === "mixed"
    ? { kind: "mixed", juz: incoming.juz || [], pages: incoming.pages || [], hizbs: incoming.hizbs || [], ranges: incoming.ranges || [] }
    : incoming.kind === "range"
      ? { kind: "mixed", juz: [], pages: [], hizbs: [], ranges: [{ surah: incoming.surah, from: incoming.from, to: incoming.to }] }
      : { kind: "mixed", juz: incoming.juz || [], pages: [], hizbs: [], ranges: [] };
  return { ...DEFAULT_QURAN_SETTINGS, ...raw, scope };
}

export function isQuranEvent(event: any): boolean {
  if (!event) return false;
  if (readQuranSettings(event)) return true;
  return /quran/i.test(String(event.subject || ""));
}

export function describeScope(scope: QuranScope): string {
  const parts: string[] = [];
  if (scope.juz?.length) parts.push(`Juz ${[...scope.juz].sort((a,b)=>a-b).join(", ")}`);
  if (scope.pages?.length) parts.push(`Pages ${[...scope.pages].sort((a,b)=>a-b).join(", ")}`);
  if (scope.hizbs?.length) parts.push(`Hizb ${[...scope.hizbs].sort((a,b)=>a-b).join(", ")}`);
  if (scope.ranges?.length) parts.push(...scope.ranges.map(r => `Surah ${r.surah}: ${r.from}–${r.to}`));
  return parts.join(" · ") || "No recitation range selected";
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
  const requests: Promise<any[]>[] = [];
  const get = async (path: string) => {
    const r = await fetch(`${API}/${path}/quran-uthmani`);
    const d = await r.json();
    if (d?.code !== 200 || !Array.isArray(d?.data?.ayahs)) throw new Error(`Could not load Qur'an range: ${path}`);
    return d.data.ayahs as any[];
  };
  for (const j of scope.juz || []) requests.push(get(`juz/${j}`));
  for (const p of scope.pages || []) requests.push(get(`page/${p}`));
  for (const h of scope.hizbs || []) for (let q = (h - 1) * 4 + 1; q <= h * 4; q++) requests.push(get(`hizbQuarter/${q}`));
  for (const r of scope.ranges || []) requests.push((async () => {
    const d = await fetch(`${API}/surah/${r.surah}/quran-uthmani`).then(x => x.json());
    if (d?.code !== 200) throw new Error(`Could not load Surah ${r.surah}`);
    return (d.data.ayahs as any[]).filter(a => a.numberInSurah >= r.from && a.numberInSurah <= r.to);
  })());
  const groups = await Promise.all(requests);
  const unique = new Map<string, PoolAyah>();
  groups.flat().forEach((a) => {
    // The API normally returns a nested surah object. Guard it because a partial
    // or inconsistent response must not crash competition creation.
    const surahNumber = typeof a?.surah === "number" ? a.surah : a?.surah?.number;
    const ayahNumber = a?.numberInSurah;
    const text = typeof a?.text === "string" ? a.text : "";
    if (!Number.isInteger(surahNumber) || !Number.isInteger(ayahNumber) || !text.trim()) return;
    const surahEn = typeof a?.surah?.englishName === "string" ? a.surah.englishName : `Surah ${surahNumber}`;
    const surahAr = typeof a?.surah?.name === "string" ? a.surah.name : "";
    const key = `${surahNumber}:${ayahNumber}`;
    if (!unique.has(key)) unique.set(key, {
      surah: surahNumber, surahEn, surahAr, ayah: ayahNumber,
      text: clean(text, surahNumber, ayahNumber),
    });
  });
  const pool = [...unique.values()].filter(a => a.text.length > 0).sort((a,b) => a.surah-b.surah || a.ayah-b.ayah);
  if (!pool.length) throw new Error("The selected Qur’an range returned no usable verses. Please check your selection and try again.");
  return pool;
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

/**
 * Curated Tajweed examples. These are explicit references, not inferred rules.
 * An item is emitted only when its exact target word is present in the selected
 * Qur'an text; unmatched entries are skipped rather than guessed.
 */
const VERIFIED_TAJWEED_EXAMPLES = [
  { surah: 2, ayah: 2, word: "هُدًى لِّلْمُتَّقِينَ", rule: "Idghām without ghunnah (tanwīn before ل)" },
  { surah: 88, ayah: 8, word: "وُجُوهٌ يَوْمَئِذٍ", rule: "Idghām with ghunnah (tanwīn before ي)" },
  { surah: 104, ayah: 4, word: "لَيُنْبَذَنَّ", rule: "Iqlāb (نْ before ب within the word)" },
  { surah: 113, ayah: 1, word: "الْفَلَقِ", rule: "Lām qamariyyah" },
  { surah: 114, ayah: 1, word: "النَّاسِ", rule: "Lām shamsiyyah" },
  { surah: 2, ayah: 5, word: "مِنْ رَبِّهِمْ", rule: "Idghām without ghunnah (نْ before ر)" },
  { surah: 2, ayah: 27, word: "مِنْ بَعْدِ", rule: "Iqlāb (نْ before ب)" },
  { surah: 113, ayah: 2, word: "مِنْ شَرِّ", rule: "Ikhfā’ ḥaqīqī (نْ before ش)" },

  { surah: 108, ayah: 1, word: "إِنَّا", rule: "Ghunnah on nūn mushaddadah" },
  { surah: 2, ayah: 6, word: "سَوَاءٌ", rule: "Madd ṭabī‘ī (alif madd)" },
  { surah: 112, ayah: 1, word: "أَحَدٌ", rule: "Qalqalah when stopping on دْ" },
] as const;
const normTajweed = (s: string) => s.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "").replace(/[أإآٱ]/g, "ا");

export function buildTajweedQuestionRows(opts: { eventId: string; stageId: string; pool: PoolAyah[]; marks: number; tiles: number; used?: Set<string> }) {
  const eligible = VERIFIED_TAJWEED_EXAMPLES.flatMap(example => {
    const key = `${example.surah}:${example.ayah}`;
    if (opts.used?.has(key)) return [];
    const ayah = opts.pool.find(a => a.surah === example.surah && a.ayah === example.ayah);
    if (!ayah) return [];
    const words = ayah.text.split(/\s+/);
    const targetWords = example.word.split(/\s+/).map(normTajweed);
    const index = words.findIndex((_, i) => targetWords.every((w, offset) => normTajweed(words[i + offset] || "") === w));
    if (index < 0) return [];
    const verseLine = words.join(" ");
    const underlineLine = words.map((w, i) => i >= index && i < index + targetWords.length ? "ــــ".repeat(Math.max(2, Array.from(w).length)) : " ").join(" ");
    const marked = `${verseLine}\n${underlineLine}`;
    return [{ example, ayah, marked }];
  });
  const picked = shuffle(eligible).slice(0, opts.tiles);
  picked.forEach(({ example }) => opts.used?.add(`${example.surah}:${example.ayah}`));
  return picked.map(({ example, marked }) => ({
    event_id: opts.eventId, stage_id: opts.stageId, category: "memorization",
    question_type: "oral",
    question_text: "What is the Tajweed rule in the underlined word(s) of this verse?",
    question_text_ar: marked,
    expected_answer: example.rule,
    source_reference: `${example.surah}:${example.ayah}`,
    marks: opts.marks, difficulty: "medium", status: "approved",
  }));
}
