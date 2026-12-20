/*
  src/lib/subjectMusabaqah.ts
  ─────────────────────────────────────────────────────────────
  The General Subject Musabaqah now follows the SAME pattern as the Qur'an
  Musabaqah (see src/lib/quranMusabaqah.ts): a short pre-live setup, then the
  SAME live room every competition uses (/musabaqah/general/:id/exam).

  This file holds the only things that are specific to subject competitions:

    • the pre-live settings (stored inside general_musabaqah_events.category_targets
      under the key "subject", so no database migration is needed)
    • the QUESTION FUNCTION: paste / type a question bank in plain text and turn it
      into stage-by-stage question rows (written / oral / multiple-choice / true-false)
    • the penalty for a wrong answer used by the judge suggestion in the live room

  A subject event is any event whose subject does NOT contain "quran".
*/

export type SubjectStageType = "oral" | "short_answer" | "mcq" | "true_false";

export type SubjectStage = { name: string; type: SubjectStageType };

export type SubjectSettings = {
  version: 1;
  stages: SubjectStage[];
  marks_per_question: number;
  seconds_per_question: number;
  /** Marks lost for a wrong answer (judge-suggested, judge can always change it). */
  wrong_penalty: number;
};

export const SUBJECT_OPTIONS = [
  "Hadith", "Fiqh", "Tawheed", "Aqeedah", "Seerah", "Nahw", "Sarf", "Arabic Language",
  "Tafsir", "Usul al-Fiqh", "Adab & Akhlaq", "Islamic History", "Other",
] as const;

export const STAGE_TYPE_LABEL: Record<SubjectStageType, { title: string; hint: string }> = {
  oral: { title: "Oral question", hint: "The contestant answers aloud; the judge marks it." },
  short_answer: { title: "Short answer", hint: "A direct question with a short expected answer." },
  mcq: { title: "Multiple choice", hint: "Options A–D are shown; the judge marks the chosen one." },
  true_false: { title: "True or false", hint: "A statement the contestant must judge." },
};

export const DEFAULT_SUBJECT_SETTINGS: SubjectSettings = {
  version: 1,
  stages: [
    { name: "Round 1", type: "short_answer" },
    { name: "Round 2", type: "oral" },
  ],
  marks_per_question: 10,
  seconds_per_question: 60,
  wrong_penalty: 0,
};

export function readSubjectSettings(event: any): SubjectSettings | null {
  const raw = event?.category_targets?.subject;
  if (!raw || typeof raw !== "object") return null;
  const stages = Array.isArray(raw.stages) && raw.stages.length ? raw.stages : DEFAULT_SUBJECT_SETTINGS.stages;
  return { ...DEFAULT_SUBJECT_SETTINGS, ...raw, stages };
}

export function isSubjectEvent(event: any): boolean {
  return !!event && !/quran/i.test(String(event.subject || ""));
}

/** Marks the judge is offered after wrong answers. Whole marks only. */
export function suggestSubjectScore(marks: number, wrong: number, s: Pick<SubjectSettings, "wrong_penalty">) {
  const lost = wrong * s.wrong_penalty;
  return { lost, score: Math.max(0, Math.min(marks, Math.floor(marks - lost))) };
}

/* ═══════════════════════════════════════════════════════════════════════
   THE QUESTION FUNCTION
   ═══════════════════════════════════════════════════════════════════════

   One question per block, blocks separated by a blank line. Everything except
   the question line is optional:

     Q: Who narrated the hadith "Actions are by intentions"?
     Answer: Umar ibn al-Khattab
     Marks: 5
     Difficulty: hard
     Source: Bukhari 1

   Multiple choice (options on their own lines, answer is a letter or the text):

     Q: How many pillars of Islam are there?
     A) Three
     B) Four
     C) Five
     D) Six
     Answer: C

   True / false:

     Q: Wudu is invalid after sleeping lying down. (true/false)
     Answer: True

   Quick one-liners: "Question | Answer | marks".

   Start a new stage inside the text with a line such as  "# Stage 2"  or
   "Stage 2:" — otherwise questions are split evenly across the stages.
   Arabic questions are placed in the Arabic field automatically.
*/

export type ParsedQuestion = {
  question: string;
  questionAr: string | null;
  answer: string | null;
  options: string[] | null;
  type: SubjectStageType | null; // null = follow the stage's type
  marks: number | null;
  difficulty: "easy" | "medium" | "hard" | "expert" | null;
  source: string | null;
  stage: number | null; // 1-based, from a "# Stage n" header
  line: number;         // for error messages
};

export type ParseResult = { questions: ParsedQuestion[]; errors: string[] };

const ARABIC = /[\u0600-\u06FF]/;
const isMostlyArabic = (s: string) => {
  const ar = (s.match(/[\u0600-\u06FF]/g) || []).length;
  const lat = (s.match(/[A-Za-z]/g) || []).length;
  return ar > 0 && ar >= lat;
};

const STAGE_HEADER = /^\s*(?:#+\s*)?(?:stage|round|مرحلة)\s*(\d+)\s*[:\-–—]?\s*.*$/i;
const Q_PREFIX = /^\s*(?:q(?:uestion)?\s*\d*|\d+|س)\s*[:.)\-–—]\s*/i;
const OPTION_LINE = /^\s*\(?([A-Da-dأ-د])[).:\-]\s+(.+)$/;
const ANSWER_LINE = /^\s*(?:answer|ans|a|correct|الجواب|الإجابة)\s*[:=\-–—]\s*(.+)$/i;
const MARKS_LINE = /^\s*(?:marks?|points?|score|درجة)\s*[:=]\s*(\d+(?:\.\d+)?)\s*$/i;
const DIFF_LINE = /^\s*(?:difficulty|level)\s*[:=]\s*(easy|medium|hard|expert)\s*$/i;
const SOURCE_LINE = /^\s*(?:source|ref(?:erence)?|مصدر)\s*[:=]\s*(.+)$/i;
const TYPE_TAG = /\s*\((true\s*\/\s*false|t\s*\/\s*f|mcq|oral|short(?:\s*answer)?)\)\s*$/i;

const TF_WORDS = new Set(["true", "false", "صح", "خطأ", "صحيح"]);

function letterIndex(l: string): number {
  const u = l.toUpperCase();
  if (u >= "A" && u <= "D") return u.charCodeAt(0) - 65;
  return "أبجد".indexOf(l);
}

export function parseQuestionBank(text: string): ParseResult {
  const questions: ParsedQuestion[] = [];
  const errors: string[] = [];
  const lines = (text || "").replace(/\r/g, "").split("\n");

  let stage: number | null = null;
  let block: { text: string; line: number }[] = [];

  const flush = () => {
    if (!block.length) return;
    const q = parseBlock(block, stage, errors);
    if (q) questions.push(q);
    block = [];
  };

  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) { flush(); return; }
    const sh = line.match(STAGE_HEADER);
    // A stage header is a line that is ONLY a header (so "Round 2 of the hadith…" as a question still works).
    if (sh && /^\s*(?:#+\s*)?(?:stage|round|مرحلة)\s*\d+\s*[:\-–—]?\s*[^?]*$/i.test(line) && !Q_PREFIX.test(line)) {
      flush(); stage = Number(sh[1]); return;
    }
    block.push({ text: line, line: i + 1 });
  });
  flush();
  return { questions, errors };
}

function parseBlock(block: { text: string; line: number }[], stage: number | null, errors: string[]): ParsedQuestion | null {
  const first = block[0];

  // One-liner: Question | Answer | marks
  if (block.length === 1 && first.text.includes("|")) {
    const parts = first.text.split("|").map(s => s.trim());
    const qText = parts[0].replace(Q_PREFIX, "").trim();
    if (!qText) { errors.push(`Line ${first.line}: empty question.`); return null; }
    const marks = parts[2] && /^\d+(\.\d+)?$/.test(parts[2]) ? Number(parts[2]) : null;
    return mk({ question: qText, answer: parts[1] || null, marks, stage, line: first.line });
  }

  let question = "";
  let answer: string | null = null;
  let marks: number | null = null;
  let difficulty: ParsedQuestion["difficulty"] = null;
  let source: string | null = null;
  const options: string[] = [];
  let correctLetter: number | null = null;
  const extra: string[] = [];

  block.forEach(({ text }, idx) => {
    let m: RegExpMatchArray | null;
    if ((m = text.match(MARKS_LINE))) { marks = Number(m[1]); return; }
    if ((m = text.match(DIFF_LINE))) { difficulty = m[1].toLowerCase() as any; return; }
    if ((m = text.match(SOURCE_LINE))) { source = m[1].trim(); return; }
    if (idx > 0 && (m = text.match(ANSWER_LINE)) && !OPTION_LINE.test(text.replace(ANSWER_LINE, "$1 ) x"))) {
      const val = m[1].trim();
      // "Answer: C" / "Answer: c)" → points at an option
      const letter = val.match(/^\(?([A-Da-dأ-د])\)?\.?$/);
      if (letter) correctLetter = letterIndex(letter[1]);
      answer = val; return;
    }
    if (idx > 0 && (m = text.match(OPTION_LINE))) { options.push(m[2].trim()); return; }
    if (idx === 0) { question = text.replace(Q_PREFIX, "").trim(); return; }
    extra.push(text); // continuation of the question text
  });

  if (extra.length) question = [question, ...extra].join("\n");
  if (!question) { errors.push(`Line ${first.line}: empty question.`); return null; }

  let type: ParsedQuestion["type"] = null;
  const tag = question.match(TYPE_TAG);
  if (tag) {
    question = question.replace(TYPE_TAG, "").trim();
    const t = tag[1].toLowerCase().replace(/\s+/g, "");
    type = t === "mcq" ? "mcq" : t === "oral" ? "oral" : t.startsWith("short") ? "short_answer" : "true_false";
  }

  let opts: string[] | null = null;
  if (options.length) {
    if (options.length < 2) { errors.push(`Line ${first.line}: a multiple-choice question needs at least two options.`); return null; }
    opts = options.slice(0, 6);
    type = "mcq";
    if (correctLetter !== null && correctLetter >= 0 && opts[correctLetter] !== undefined) {
      answer = `${String.fromCharCode(65 + correctLetter)}. ${opts[correctLetter]}`;
    } else if (answer) {
      const hit = opts.findIndex(o => o.toLowerCase() === String(answer).toLowerCase());
      if (hit >= 0) answer = `${String.fromCharCode(65 + hit)}. ${opts[hit]}`;
    } else {
      errors.push(`Line ${first.line}: multiple-choice question has no "Answer:" line.`);
    }
  } else if (answer && TF_WORDS.has(String(answer).toLowerCase())) {
    type = type || "true_false";
    opts = ["True", "False"];
    answer = /^(true|صح|صحيح)$/i.test(String(answer)) ? "True" : "False";
  } else if (type === "true_false") {
    opts = ["True", "False"];
  }

  return mk({ question, answer, options: opts, type, marks, difficulty, source, stage, line: first.line });
}

function mk(p: Partial<ParsedQuestion> & { question: string; line: number }): ParsedQuestion {
  const arabic = isMostlyArabic(p.question);
  return {
    question: p.question,
    questionAr: arabic ? p.question : null,
    answer: p.answer ?? null,
    options: p.options ?? null,
    type: p.type ?? null,
    marks: p.marks ?? null,
    difficulty: p.difficulty ?? null,
    source: p.source ?? null,
    stage: p.stage ?? null,
    line: p.line,
  };
}

/** Spread parsed questions over the stages: explicit "# Stage n" wins, the rest are split evenly in order. */
export function assignToStages(items: ParsedQuestion[], stageCount: number): number[] {
  const out: number[] = new Array(items.length).fill(0);
  const free = items.map((q, i) => (q.stage && q.stage >= 1 && q.stage <= stageCount ? -1 : i)).filter(i => i >= 0);
  items.forEach((q, i) => { if (q.stage && q.stage >= 1 && q.stage <= stageCount) out[i] = q.stage - 1; });
  const per = Math.max(1, Math.ceil(free.length / stageCount));
  free.forEach((idx, k) => { out[idx] = Math.min(stageCount - 1, Math.floor(k / per)); });
  return out;
}

export function buildSubjectQuestionRows(opts: {
  eventId: string;
  items: ParsedQuestion[];
  stageIds: string[];
  stageTypes: SubjectStageType[];
  marks: number;
}) {
  const { eventId, items, stageIds, stageTypes, marks } = opts;
  const where = assignToStages(items, stageIds.length);
  return items.map((q, i) => {
    const s = where[i];
    const type = q.type || stageTypes[s] || "short_answer";
    const isTF = type === "true_false";
    const options = q.options ?? (isTF ? ["True", "False"] : null);
    return {
      event_id: eventId,
      stage_id: stageIds[s],
      category: "comprehension",
      question_type: type,
      question_text: q.question,
      question_text_ar: q.questionAr,
      expected_answer: q.answer,
      options,
      source_reference: q.source,
      marks: q.marks ?? marks,
      difficulty: q.difficulty ?? "medium",
      status: "approved",
    };
  });
}
