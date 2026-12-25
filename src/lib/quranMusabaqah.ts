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
  /** Optional Surah focus for each stage; null uses the full selected scope. */
  stage_surahs?: (number | null)[];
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
  stage_surahs: [null, null, null],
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
  const stageTypes = raw.stage_types || DEFAULT_QURAN_SETTINGS.stage_types;
  const incomingStageSurahs = Array.isArray(raw.stage_surahs) ? raw.stage_surahs : [];
  return { ...DEFAULT_QURAN_SETTINGS, ...raw, scope, stage_types: stageTypes, stage_surahs: stageTypes.map((_: any, i: number) => incomingStageSurahs[i] ?? null) };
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
export type PoolAyah = { surah: number; surahEn: string; surahAr: string; ayah: number; text: string; tajweed?: string };

const API = "https://api.alquran.cloud/v1";

// alquran.cloud prepends the basmalah (4 words) to ayah 1 of every surah except 1 and 9.
function clean(text: string, surah: number, ayah: number): string {
  let t = text;
  if (ayah === 1 && surah !== 1 && surah !== 9) t = t.split(" ").slice(4).join(" ");
  return t.trim();
}

export async function fetchQuranPool(scope: QuranScope, withTajweed = false): Promise<PoolAyah[]> {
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
  if (withTajweed) await attachTajweed(pool);
  return pool;
}

/** Adds alquran.cloud's tajweed markup, e.g. "[f:12[ن ]ت", to every ayah in the pool. */
async function attachTajweed(pool: PoolAyah[]) {
  await Promise.all([...new Set(pool.map(a => a.surah))].map(async surah => {
    const d = await fetch(`${API}/surah/${surah}/quran-tajweed`).then(r => r.json());
    if (d?.code !== 200 || !Array.isArray(d?.data?.ayahs)) throw new Error(`Could not load tajweed for Surah ${surah}`);
    const byNumber = new Map<number, string>(d.data.ayahs.map((a: any) => [a.numberInSurah, String(a.text)]));
    pool.filter(a => a.surah === surah).forEach(a => { a.tajweed = byNumber.get(a.ayah); });
  }));
}

/** Rules a student can be asked about (silent letters, hamzat al-wasl and natural madd are left out). */
const TAJWEED_RULES: Record<string, string> = {
  l: "لام شمسية", p: "مد جائز", m: "مد لازم", o: "مد واجب", q: "قلقلة", c: "إخفاء شفوي", f: "إخفاء",
  w: "إدغام شفوي", i: "إقلاب", a: "إدغام بغنة", u: "إدغام بلا غنة", d: "إدغام متجانسين", b: "إدغام متقاربين", g: "غنة",
};
// alquran.cloud names "madda necessary" (m) and "madda obligatory" (o) after their English labels:
// m is the 6-count madd lazim, o is the 4–5 count madd wajib.
const MAX_HIGHLIGHTS = 4;

/** Turns the API markup into words, each character tagged with its rule code (or ""). */
function parseTajweed(markup: string) {
  const chars: { c: string; rule: string; group: number }[] = [];
  const re = /\[([a-z])(?::\d+)?\[([^\]]*)\]/g;
  let last = 0, group = 0, m: RegExpExecArray | null;
  const push = (text: string, rule: string) => { if (rule) group += 1; for (const c of text) chars.push({ c, rule, group: rule ? group : 0 }); };
  while ((m = re.exec(markup))) { push(markup.slice(last, m.index), ""); push(m[2], TAJWEED_RULES[m[1]] ? m[1] : ""); last = re.lastIndex; }
  push(markup.slice(last), "");
  return chars;
}

/** The verse with up to four places wrapped in ⟦ ⟧, plus the answer key for the judge. */
function markTajweed(a: PoolAyah) {
  if (!a.tajweed) return null;
  let chars = parseTajweed(a.tajweed);
  if (a.ayah === 1 && a.surah !== 1 && a.surah !== 9) {
    let spaces = 0;
    const start = chars.findIndex(x => x.c === " " && ++spaces === 4);
    if (start >= 0) chars = chars.slice(start + 1);
  }
  const groups = new Map<number, string>();
  chars.forEach(x => { if (x.group) groups.set(x.group, x.rule); });
  if (!groups.size) return null;
  // Highlight every tajweed rule occurrence in the ayah; a single verse may contain many.
  const chosen = new Set(groups.keys());
  let verse = "", open = 0;
  const answers: string[] = [];
  chars.forEach((x, i) => {
    const g = chosen.has(x.group) ? x.group : 0;
    if (g !== open) {
      if (open) verse += "⟧";
      if (g) {
        verse += "⟦";
        const before = chars.slice(0, i).map(y => y.c).join("").split(" ").pop() || "";
        const after = chars.slice(i).map(y => y.c).join("");
        const inside = chars.filter(y => y.group === g).length;
        const word = before + after.slice(0, inside) + after.slice(inside).split(" ")[0];
        answers.push(`${answers.length + 1}) ${word.trim()} — ${TAJWEED_RULES[x.rule]}`);
      }
      open = g;
    }
    verse += x.c;
  });
  if (open) verse += "⟧";
  return { verse: verse.trim(), answer: answers.join("\n") };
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
  pool: PoolAyah[]; tiles: number; marks: number; used: Set<string>; focusSurah?: number | null;
}) {
  const { eventId, stageId, type, pool, tiles, marks, used } = opts;
  const focusedPool = opts.focusSurah ? pool.filter(a => a.surah === opts.focusSurah) : pool;
  const sourcePool = focusedPool.length ? focusedPool : pool;
  const minWords = type === "continuation" ? 4 : 1;
  const candidates = shuffle(sourcePool.filter((a) => !used.has(`${a.surah}:${a.ayah}`) && a.text.split(" ").length >= minWords));
  const picked = candidates.slice(0, tiles);
  picked.forEach((a) => used.add(`${a.surah}:${a.ayah}`));
  return picked.map((a) => {
    const cont = type === "continuation";
    return {
      event_id: eventId, stage_id: stageId, category: "memorization",
      question_type: type,
      question_text: cont
        ? `Continue the recitation — Surah ${a.surahEn}, ayah ${a.ayah}`
        : `Recite Surah ${a.surahEn}, ayah ${a.ayah}`,
      question_text_ar: a.text,
      expected_answer: a.text, source_reference: `${a.surah}:${a.ayah}`,
      marks, difficulty: "medium", status: "approved",
    };
  });
}

export function buildTajweedQuestionRows(opts: { eventId: string; stageId: string; pool: PoolAyah[]; marks: number; tiles: number; used?: Set<string>; focusSurah?: number | null }) {
  const focusedPool = opts.focusSurah ? opts.pool.filter(a => a.surah === opts.focusSurah) : opts.pool;
  const sourcePool = focusedPool.length ? focusedPool : opts.pool;
  const candidates = shuffle(sourcePool.filter(a => !opts.used?.has(`${a.surah}:${a.ayah}`)));
  // Short and medium verses first, so the question fits on a phone screen.
  const ordered = [...candidates.filter(a => a.text.split(" ").length <= 20), ...candidates.filter(a => a.text.split(" ").length > 20)];
  const rows: any[] = [];
  for (const a of ordered) {
    if (rows.length >= opts.tiles) break;
    const marked = markTajweed(a);
    if (!marked) continue;
    opts.used?.add(`${a.surah}:${a.ayah}`);
    rows.push({
      event_id: opts.eventId, stage_id: opts.stageId, category: "memorization",
      question_type: "oral",
      question_text: "ما حكم التجويد في هذه الآية؟",
      question_text_ar: marked.verse,
      expected_answer: marked.answer,
      source_reference: `${a.surah}:${a.ayah}`,
      marks: opts.marks, difficulty: "medium", status: "approved",
    });
  }
  return rows;
}
