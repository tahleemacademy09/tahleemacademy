// src/pages/student/HifdhDailyRevisionPage.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Standalone Daily Hifdh Revision page — completely separate from Murojah
//
//  Route: /student/hifdh-daily
//
//  Sections:
//    • Today   — today's pages, start session CTA, week progress strip
//    • Schedule — full day-by-day programme timeline
//    • History  — past sessions with scores and breakdown
//
//  Session flow (full-screen overlay):
//    intro → reading (recite aloud, AI listens) → page_result (≥75% gate)
//    → testing (MCQ, ≥75% gate) → complete (submit + notify)
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { playbackGainFor, decodeForPlayback, freshPlaybackContext, preferSpeaker } from "@/lib/audioEnhance";
import { logRecitationMisses } from "@/lib/recitationMissLog";
import { stripWaqf, normalizeArabic, wordsMatch, compareWords, analyzeRecitation, scoreOf, encodeGrades, scoreAgainstAyahs, type WordResult, type AyahScoring } from "@/lib/recitationCompare";
import { saveHifdhRecording, resolveHifdhSessionAudio } from "@/lib/hifdhAudio";
import { mergeAudioSegments } from "@/lib/mergeAudioSegments";
import { startListening } from "@/lib/browserSpeech";
import { useHifdhSettings, DEFAULT_HIFDH_SETTINGS } from "@/hooks/useHifdhSettings";
import HifdhLiveClass from "@/components/hifdh/HifdhLiveClass";
import { prefetchGlyphPage } from "@/components/quran/mushafGlyphs";
import { getAyahPage } from "@/lib/quranTextApi";
import PortionStudy from "@/components/hifdh/PortionStudy";
import DailyReadReveal, { readRevealSupported, type RevealHandle, type RevealFinish } from "@/components/hifdh/DailyReadReveal";
import {
  ArrowLeft, Mic, MicOff, BookOpen, CalendarDays, Clock, Trophy,
  Star, CheckCircle, CheckCircle2, AlertCircle, ChevronDown, ChevronUp,
  Flame, Target, TrendingUp, Play, Pause, RefreshCcw, Heart, Loader2,
  BookMarked, BarChart2, Lock, ShieldCheck, Bell, Eye,
  SkipBack, SkipForward, Timer as TimerIcon, Camera,
} from "lucide-react";
// Per-surah CDN audio (everyayah.com) — keyed by (surahNum, verseNumInSurah), NOT the
// global 1-6236 ayah id. Using this avoids the "wrong page audio" bug where the old
// islamic.network URL was built from an in-surah verse number misread as a global id,
// which made low verse numbers (1-7) always resolve to Surah Al-Fatihah audio.
import { audioUrl as quranAyahAudioUrl, SURAHS } from "@/components/hifdh/surahData";
// Face-capture proctoring — same engine used by HifdhTest.tsx / ExamTaking.tsx.
import { useProctoring } from "@/hooks/useProctoring";
import ProctoringOverlay from "@/components/exam/ProctoringOverlay";
import MushafPageView from "@/components/hifdh/MushafPageView";
import HifdhReciterMushaf, { type ReciterHandle } from "@/components/hifdh/HifdhReciterMushaf";
import RecitationResultGrid from "@/components/hifdh/RecitationResultGrid";
// Read & Reveal hands its word-by-word grading to the page through this small registry (no model involved).
import { registerCtcGrading, ctcScoringFor, ctcAnalysisFor } from "@/lib/ctcGrading";
import { refTokens } from "@/lib/recitationCompare";
import { KNOWLEDGE } from "@/lib/hifdhKnowledge";
// Recitation is graded live by Read & Reveal (the browser's Arabic speech recognition) — no AI model is downloaded or run.

// ── Lazy surah lookup ─────────────────────────────────────────────────────
// Building this map at module init time (`const X = Object.fromEntries(SURAHS.map(...))`)
// caused a production TDZ crash ("Cannot access 'le' before initialization") because
// Rollup scope-hoists this chunk together with surahData and the init order of the
// cross-module `SURAHS` binding is not guaranteed. A Proxy defers the lookup until
// after all module bindings have initialized, eliminating the TDZ entirely.
// Audio of the recitation is NOT recorded: phones cannot listen (speech recognition) and record on the same microphone,
// and the recitation is graded live anyway. Set to true to try recording again (it is kept only where the phone allows it).
const RECORD_AUDIO = false;

const SURAH_NAME_BY_NUM: Record<number, { name: string; arabicName: string }> =
  new Proxy({} as Record<number, { name: string; arabicName: string }>, {
    get(_t, key) {
      const num = Number(key);
      if (!Number.isFinite(num)) return undefined;
      const s = SURAHS.find(x => x.num === num);
      return s ? { name: s.name, arabicName: s.arabicName } : undefined;
    },
  });

/* ── Design tokens ──────────────────────────────────────────────── */
const G0   = "#061409";
const G1   = "#0f2d1f";
const G2   = "#1a3d27";
const G3   = "#276749";
const GOLD = "#c9a84c";
const GOLD_L = "#e6c97a";
const W    = "#ffffff";
const WARM = "#faf8f4";
const BRD  = "#e5ddd3";
const INK  = "#1a1209";
const PASS = "#16a34a";
const FAIL = "#dc2626";
const AMBER = "#d97706";
const PURPLE = "#7c3aed";
// ─────────────────────────────────────────────────────────────────────────────
// IndexedDB helpers — persist partial recording blobs across page refreshes.
// sessionStorage cannot hold binary data of this size; IDB has no practical limit.
// ─────────────────────────────────────────────────────────────────────────────
import { idbSaveBlob, idbLoadBlob, idbDeleteBlob, recMetaKey, recSegKey, clearSavedRecording } from "@/lib/hifdhRecordingStore";

const PASS_THRESHOLD = 90; // fallback only — the real pass mark is the admin setting (academy_settings.hifdh_pass_mark), read inside SessionOverlay
const MAX_PAGE_MISTAKES = 7; // more mistakes than this on one page → that page is recited again before moving on
const TEST_PASS_THRESHOLD = 55;

import { isCumulative, pagesForWorkDay, newPagesForWorkDay, cycleDayOf, cycleNumberOf, CYCLE_LENGTH } from "@/lib/revisionCycle";
import { JUZ_START_PAGES, SURAH_START_PAGES, getHizbStartPage, assignmentPageList, pageClipForAssignment, segmentsToPages, segmentLabel, legacyFieldsFromSegments, withSegments, parseSegments, allowedVerseRangesForPage, type Segment } from "@/lib/hifdhSegments";

/* ── Interfaces ─────────────────────────────────────────────────── */
interface Assignment {
  id: string; student_id: string;
  mode: "juz" | "hizb" | "surah";
  selected_items: number[]; daily_pages: number;
  program_start?: string; starts_on?: string;
  days_off?: number[];     weekend_off?: boolean;
  program_days?: number;   notes?: string;
}
interface DailyLog {
  id: string; log_date: string; completed: boolean;
  assignment_id?: string | null;
  avg_score: number | null; pages_revised: number | null;
  duration_secs: number | null;
  acknowledged_at?: string | null;
  session_data?: {
    page_results?: PageResult[]; errors?: any[];
    audio_url?: string | null;
    audio_path?: string | null;
    recitation_score?: number; test_score?: number;
    pages_done?: number[];
    teacher_override?: any;
  };
}
interface AyahWord { text: string; line_number: number; }
interface Ayah {
  number: number; numberInSurah: number; text: string;
  surah: { number: number; name: string; englishName: string };
  words?: AyahWord[];
  pageNumber?: number;
}
interface PageResult {
  pageNum: number; score: number; errorWords: string[]; ayahs: Ayah[];
  ayahCorrectness?: boolean[]; transcript?: string;
  /** snapshot of the green/yellow/red grading (encodeGrades) + extra words heard — read by the admin / teacher review */
  grades?: string; extras?: string[]; grouped_recording?: boolean;
  /** what the CTC model heard for each page word (same order as the grid) — shown under each word on the admin / teacher review */
  heard_words?: string[];
}
interface Question {
  id: number;
  // mcq = multiple choice  |  record = student records answer  |  listen_record = play audio then record
  type: "mcq_next" | "mcq_blank" | "mcq_continuation" | "record_continue" | "record_complete" | "listen_choose" | "listen_record" | "tafsir_verse" | "tafsir_meaning" | "quiz_fact";
  section: "A" | "B";
  isErrorFocused?: boolean;
  // For MCQ
  prompt: string; promptLabel: string;
  options: string[]; correct: number; correctText: string;
  /** Exact Qur'an ayah(s) the student must recite in a Read & Reveal test question. */
  revealAyahs?: Ayah[];
  /** Printed Mushaf pages containing the requested passage; non-current review uses text fallback. */
  revealPageNumbers?: number[];
  /** Longer structured recall task, prioritised when the test is assembled. */
  passageType?: "page_completion" | "cross_page" | "continuation";
  // For LISTEN questions: a fragment of an ayah to play (TTS via Web Speech or stored text)
  listenText?: string;
  // Global ayah number (1-6236) — used as fallback CDN key when surah+verse CDN fails.
  listenGlobalNum?: number;
  // Surah number + in-surah verse number — used together to build the correct
  // per-surah CDN audio URL (fixes the bug where listen questions played Al-Fatihah
  // audio regardless of which page/surah the question was actually about).
  listenAyahNum?: number;
  listenSurahNum?: number;
  // For RECORD questions: what the student should recite
  recordPrompt?: string;
  // Snippet of just a few words, not full verse
  snippet?: boolean;
  // TAFSEER questions — bilingual (Arabic + English) wording, and an English line under every option.
  promptAr?: string;       // the question, in Arabic
  promptEn?: string;       // the question, in English
  promptSubEn?: string;    // English meaning shown under the main prompt (tafsir_meaning)
  optionsEn?: string[];    // English text matching each entry of `options`
}
type Phase = "intro"|"pre_test_review"|"reading"|"page_result"|"proctor_intro"|"testing"|"test_result"|"complete";
type MainTab = "today"|"schedule"|"history";

/** every question the student answers by speaking */
const isRecType = (q?: { type: string } | null): boolean => !!q && (q.type === "record_continue" || q.type === "record_complete" || q.type === "listen_record");
/** questions that open with the reciter's audio */
const isListenType = (q?: { type: string } | null): boolean => !!q && (q.type === "listen_choose" || q.type === "listen_record");

/** a spoken-answer question whose cue verse is played by the reciter first (the full-page test screen) */
const hasReciterCue = (q?: Question | null): boolean => !!q && isRecType(q) && !!q.listenSurahNum && !!q.listenAyahNum;

/* ── Day descriptor ─────────────────────────────────────────────── */
interface ProgramDay {
  dayNum: number; date: string; isWorkingDay: boolean;
  pages: number[]; status: "done"|"missed"|"today"|"future";
  log?: DailyLog;
}

/* ── Quran page maps (Madani Mushaf, 604 pages) ─────────────────── */

/**
 * Returns the absolute Quran page number where the assignment content begins.
 * For Juz 28 → 542, so day 1 = page 542, day 2 = page 543, etc.
 */
function getAssignmentStartPage(a: Assignment): number {
  const list = assignmentPageList(a);          // mixed juz/hizb/surah/page segments
  if (list) return list[0];
  const first = a.selected_items?.[0];
  if (!first) return 1;
  if (a.mode === "juz")   return JUZ_START_PAGES[first]  ?? 1;
  if (a.mode === "hizb")  return getHizbStartPage(first);
  if (a.mode === "surah") return SURAH_START_PAGES[first] ?? 1;
  return 1;
}

/* ── Helpers ────────────────────────────────────────────────────── */
/** Teacher's note shown to the student: only the free-text `custom` part of the notes JSON
 *  (the rest — segments, programStart, etc. — is internal and must never be displayed). */
function teacherNote(notes?: string | null): string {
  if (!notes) return "";
  try {
    const o = JSON.parse(notes);
    if (o && typeof o === "object") return typeof o.custom === "string" ? o.custom.trim() : "";
  } catch { /* plain-text note */ }
  return notes;
}
function getStartDate(a: Assignment): string|undefined {
  return a.program_start || a.starts_on || undefined;
}
function getDaysOff(a: Assignment): number[] {
  if (Array.isArray(a.days_off)) return a.days_off;
  return a.weekend_off ? [0] : [];
}
function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d.toISOString().split("T")[0];
}
function todayISO(): string { return new Date().toISOString().split("T")[0]; }

/** Working days elapsed from startDate up to (not including) today */
function workingDaysElapsed(startDate: string, daysOff: number[]): number {
  const start = new Date(startDate + "T00:00:00");
  const now   = new Date(); now.setHours(0,0,0,0);
  let count = 0; const cur = new Date(start);
  while (cur < now) {
    if (!daysOff.includes(cur.getDay())) count++;
    cur.setDate(cur.getDate()+1);
  }
  return count;
}

/** Build full programme day list with correct absolute Quran page numbers */
function buildProgramDays(
  a: Assignment,
  logs: DailyLog[],
  today: string,
): ProgramDay[] {
  const startDate = getStartDate(a);
  if (!startDate) return [];
  const base       = getAssignmentStartPage(a);  // e.g. Juz 28 → page 542
  const daysOff    = getDaysOff(a);
  const totalDays  = a.program_days ?? 30;
  const logMap     = new Map(logs.map(l => [l.log_date, l]));
  const days: ProgramDay[] = [];
  let workDayIdx = 0;
  let calDay = 0;

  while (workDayIdx < totalDays) {
    const date      = addDays(startDate, calDay);
    const dayOfWeek = new Date(date+"T00:00:00").getDay();
    const isWork    = !daysOff.includes(dayOfWeek);
    if (isWork) {
      const pages  = pagesForWorkDay({ base, dailyPages: a.daily_pages, workDayIdx, cumulative: isCumulative(a), pageList: assignmentPageList(a) });
      const log    = logMap.get(date);
      const status: ProgramDay["status"] =
        date < today  ? (log?.completed || log?.session_data?.teacher_override ? "done" : "missed")
        : date===today ? (log?.completed || log?.session_data?.teacher_override ? "done" : "today")
        : "future";
      days.push({ dayNum: workDayIdx+1, date, isWorkingDay: true, pages, status, log });
      workDayIdx++;
    }
    calDay++;
    if (calDay > totalDays*3) break;
  }
  return days;
}

/** Today's absolute Quran page numbers, offset from the Juz/Hizb/Surah start */
function getTodayPages(a: Assignment): number[] {
  const base      = getAssignmentStartPage(a);   // e.g. Juz 28 → 542
  const startDate = getStartDate(a);
  const elapsed   = startDate ? workingDaysElapsed(startDate, getDaysOff(a)) : 0;
  // Cumulative 5-day cycle: day 1 = 1 page, day 2 = 2 pages … day 5 = 5 pages, day 6 starts fresh.
  return pagesForWorkDay({ base, dailyPages: a.daily_pages, workDayIdx: elapsed, cumulative: isCumulative(a), pageList: assignmentPageList(a) });
}

/** Where today sits in the 5-day cycle (for the "Day 3 of 5" label). */
function getTodayCycleInfo(a: Assignment) {
  const startDate = getStartDate(a);
  const idx = startDate ? workingDaysElapsed(startDate, getDaysOff(a)) : 0;
  return {
    cumulative: isCumulative(a),
    cycleNumber: cycleNumberOf(idx),
    cycleDay: cycleDayOf(idx),
    newPages: newPagesForWorkDay({ base: getAssignmentStartPage(a), dailyPages: a.daily_pages, workDayIdx: idx, pageList: assignmentPageList(a) }),
  };
}

/* ── Quran fetcher ──────────────────────────────────────────────── */
async function fetchPageAyahs(page: number): Promise<Ayah[]> {
  // Primary: qurancdn (quran.com) API — includes per-word line_number for authentic mushaf layout
  try {
    const r = await fetch(
      `https://api.qurancdn.com/api/qdc/verses/by_page/${page}?words=true&per_page=50&fields=text_uthmani`,
    );
    if (r.ok) {
      const j = await r.json();
      const verses: any[] = j?.verses ?? [];
      if (verses.length > 0) {
        return verses.map((v: any) => {
          // The qdc by_page response has NO chapter_id — only verse_key ("29:1"). Reading
          // chapter_id alone made surah.number 0, so the assigned-surah clip matched nothing and
          // silently fell back to the WHOLE page (previous surah's verses scored as "missing").
          const vkParts = String(v.verse_key ?? "").split(":");
          const chapterNo = Number(v.chapter_id ?? vkParts[0]) || 0;
          const meta = SURAH_NAME_BY_NUM[chapterNo];
          return {
          // NOTE: `number` here is the global 1-6236 ayah id when available from the API,
          // but we no longer rely on it for audio playback (see quranAyahAudioUrl below) —
          // audio is keyed off surah.number + numberInSurah instead, which is always correct.
          number: v.id ?? v.verse_number ?? 0,
          numberInSurah: v.verse_number ?? (Number(vkParts[1]) || 0),
          text: v.text_uthmani ?? v.words?.map((w: any) => w.text_uthmani ?? w.text).join(" ") ?? "",
          surah: {
            number: chapterNo,
            name: meta?.arabicName ?? "",
            englishName: meta?.name ?? "",
          },
          words: (v.words ?? [])
            .filter((w: any) => w.char_type_name !== "end")
            .map((w: any) => ({
              text: w.text_uthmani ?? w.text ?? "",
              line_number: w.line_number ?? 0,
            })),
          };
        });
      }
    }
  } catch { /* fall through */ }
  // Fallback: alquran.cloud (no line data, layout will still work)
  const r = await fetch(`https://api.alquran.cloud/v1/page/${page}/quran-uthmani`);
  if (!r.ok) return [];
  const j = await r.json();
  return (j?.data?.ayahs ?? []) as Ayah[];
}

/* ── Arabic scoring: helpers live in @/lib/recitationCompare ── */
function stripDiacritics(t: string): string { return normalizeArabic(t); }

/**
 * scoreFromCompareWords — the score % shown to the student MUST come from
 * exactly the same comparison the word-by-word grid uses (compareWords'
 * global LCS alignment), or the badge and the "X correct / Y missing" counts
 * can silently disagree — which is exactly what was happening before this
 * fix: scoreText()'s forward-only greedy window would desync after a single
 * misheard/reordered word and never recover, tanking the % (e.g. 23%) while
 * compareWords() correctly found ~83% of words present. One source of truth
 * now feeds both the badge and the grid.
 */
function scoreFromCompareWords(refText: string, gotText: string): number {
  const wordRes = compareWords(refText, gotText);
  return scoreOf(wordRes);   // heard = 1, one letter off = ½, wrong / missed = 0
}

/**
 * scoreText — sliding-window approach so Whisper's occasional verse-skip
 * doesn't penalise the whole recitation. We align the transcript against
 * the reference in 10-word windows and pick the best alignment per window,
 * which absorbs gaps caused by Whisper skipping a verse mid-transcription.
 * @deprecated kept only for reference — superseded by scoreFromCompareWords,
 * which is now the single source of truth for the page score. Do not wire
 * this back up to `score` state without also updating the word grid to match.
 */
function scoreText(transcript: string, ayahs: Ayah[], _recSecs: number): number {
  const refWords = ayahs.map(a => normalizeArabic(a.text)).join(" ").split(/\s+/).filter(Boolean);
  const gotWords = normalizeArabic(transcript).split(/\s+/).filter(Boolean);
  if (!refWords.length) return 0;
  if (!gotWords.length)  return 0;

  // Score per ayah independently, then average weighted by ayah length.
  // This prevents a skipped ayah from "using up" gotPtr and penalising later ayahs.
  let totalRef = 0; let totalMatched = 0;
  let gotSearchStart = 0; // advance forward-only after each ayah

  for (const ayah of ayahs) {
    const refW = normalizeArabic(ayah.text).split(/\s+/).filter(Boolean);
    if (!refW.length) continue;
    totalRef += refW.length;

    // Search the ENTIRE remaining transcript for this ayah's words.
    // We use a generous forward window (3× ayah length) but never go backward.
    const searchEnd = Math.min(gotWords.length, gotSearchStart + refW.length * 4 + 20);
    const window    = gotWords.slice(gotSearchStart, searchEnd);

    // Greedy LCS within window
    let matched = 0; let gj = 0; let lastHit = -1;
    for (const rw of refW) {
      for (let k = gj; k < window.length; k++) {
        if (wordsMatch(rw, window[k])) { matched++; lastHit = k; gj = k + 1; break; }
      }
    }
    totalMatched += matched;

    // Advance gotSearchStart to just after the last matched word of this ayah.
    // If nothing matched (skipped ayah), don't advance — next ayah searches same region.
    if (lastHit >= 0) gotSearchStart += lastHit + 1;
  }

  return totalRef > 0 ? Math.round((totalMatched / totalRef) * 100) : 0;
}

// ONE alignment of the transcript against all the ayahs feeds the score, the word grid, the red words and
// the green/red ayahs (see scoreAgainstAyahs). The last result is remembered, so the three calls the page
// makes right after a recitation (score, errors, per-ayah) cost one alignment, not three.
let _alignMemo: { ayahs: Ayah[]; tx: string; res: AyahScoring } | null = null;
function alignAyahs(transcript: string, ayahs: Ayah[]): AyahScoring {
  const ctcOv = ctcScoringFor(transcript, ayahs.map(a => a.text));   // CTC-only mode: the verdicts ARE the grading
  if (ctcOv) return ctcOv;
  if (_alignMemo && _alignMemo.ayahs === ayahs && _alignMemo.tx === transcript) return _alignMemo.res;
  const res = scoreAgainstAyahs(ayahs.map(a => a.text), transcript);
  _alignMemo = { ayahs, tx: transcript, res };
  return res;
}

// getErrorWords — the words of each ayah that were not found IN ORDER in the transcript.
function getErrorWords(transcript: string, ayahs: Ayah[]): string[] {
  const errors: string[] = [];
  for (const a of alignAyahs(transcript, ayahs).perAyah) {
    const missing = a.words.filter(w => w.status === "missing").map(w => w.word);
    const missFrac = a.total > 0 ? missing.length / a.total : 0;
    // If >90% of the ayah is missing the model most likely skipped the verse — flag only its first
    // few words as errors instead of the whole verse.
    if (missFrac < 0.9) errors.push(...missing);
    else errors.push(...missing.slice(0, 2));
  }
  return errors;
}

/* Per-ayah correctness: true (green) / false (red), from the same alignment as the score and the grid. */
const AYAH_GREEN_FRACTION = 0.4;
function getAyahCorrectness(transcript: string, ayahs: Ayah[], _recSecs?: number): boolean[] {
  return alignAyahs(transcript, ayahs).perAyah.map(a => a.total === 0 || (a.correct / a.total) >= AYAH_GREEN_FRACTION);
}
function shuffle<T>(arr:T[]): T[] {
  const a=[...arr];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
/* ── Arabic text styling — big, high-contrast, generous line-height so the harakat stay readable ── */
const AR_QURAN_FONT = "'Amiri Quran','Amiri','Scheherazade New','Noto Naskh Arabic',serif";
const AR_PROSE_FONT = "'Amiri','Scheherazade New','Noto Naskh Arabic',serif";
const arQuran = (size: number, lh = 2.4): React.CSSProperties => ({
  direction: "rtl", textAlign: "right", fontFamily: AR_QURAN_FONT, fontSize: size, lineHeight: lh,
  color: "#0b0802", fontWeight: 400, wordSpacing: "0.14em", textRendering: "optimizeLegibility",
  WebkitFontSmoothing: "antialiased", fontFeatureSettings: '"kern" 1, "liga" 1, "calt" 1',
});
const arProse = (size: number, lh = 2.1): React.CSSProperties => ({
  direction: "rtl", textAlign: "right", fontFamily: AR_PROSE_FONT, fontSize: size, lineHeight: lh,
  color: "#14100a", fontWeight: 400, wordSpacing: "0.08em", textRendering: "optimizeLegibility",
  WebkitFontSmoothing: "antialiased",
});

/* ── Tafsir data (Tafsir al-Muyassar in Arabic + Sahih International in English) ─────────────
   One request per page. Cached for the session. Any failure just means no tafsir questions. */
type TafsirEntry = {
  ar: string; en: string;
  /** the Arabic verse itself + where it is — needed to ask about pages that aren't today's */
  text?: string; surahNum?: number; surahName?: string; verse?: number;
  /** true = from an EARLIER page the student revised before today (not one of today's pages) */
  prev?: boolean;
};
const tafsirPageCache = new Map<number, Promise<Record<string, TafsirEntry>>>();
function fetchPageTafsir(page: number): Promise<Record<string, TafsirEntry>> {
  const hit = tafsirPageCache.get(page);
  if (hit) return hit;
  const p = (async () => {
    const out: Record<string, TafsirEntry> = {};
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      const r = await fetch(`https://api.alquran.cloud/v1/page/${page}/editions/quran-uthmani,ar.muyassar,en.sahih`, { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) return out;
      const j = await r.json();
      const eds: any[] = Array.isArray(j?.data) ? j.data : [];
      for (const ed of eds) {
        const id = String(ed?.edition?.identifier ?? "");
        const field = id === "ar.muyassar" ? "ar" : id === "en.sahih" ? "en" : id === "quran-uthmani" ? "text" : null;
        if (!field) continue;
        for (const a of ed.ayahs ?? []) {
          const k = `${a.surah?.number}:${a.numberInSurah}`;
          const e = (out[k] ||= { ar: "", en: "" });
          e[field] = String(a.text ?? "").replace(/\s+/g, " ").trim();
          e.surahNum = a.surah?.number; e.surahName = a.surah?.englishName; e.verse = a.numberInSurah;
        }
      }
    } catch { /* offline / blocked — skip tafsir questions */ }
    return out;
  })();
  tafsirPageCache.set(page, p);
  p.then(o => { if (!Object.keys(o).length) tafsirPageCache.delete(page); });
  return p;
}
async function fetchTafsirForPages(pages: number[]): Promise<Record<string, TafsirEntry>> {
  const parts = await Promise.all(pages.map(fetchPageTafsir));
  return Object.assign({}, ...parts);
}
/* ── Word-by-word meanings (quran.com) — used for the "meaning of the word" questions. Any failure = no such questions. ── */
type WordMeaning = { surah: number; verse: number; ar: string; en: string; prev?: boolean };
const wordPageCache = new Map<number, Promise<WordMeaning[]>>();
function fetchPageWords(page: number): Promise<WordMeaning[]> {
  const hit = wordPageCache.get(page);
  if (hit) return hit;
  const p = (async () => {
    const out: WordMeaning[] = [];
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12000);
      const r = await fetch(`https://api.quran.com/api/v4/verses/by_page/${page}?language=en&words=true&word_fields=text_uthmani&per_page=300`, { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) return out;
      const j = await r.json();
      for (const v of j?.verses ?? []) {
        const [sn, vn] = String(v?.verse_key ?? "").split(":").map(Number);
        for (const w of v?.words ?? []) {
          if (w?.char_type_name !== "word") continue;
          const en = String(w?.translation?.text ?? "").trim();
          const ar = String(w?.text_uthmani ?? w?.text ?? "").trim();
          if (sn && vn && en && ar) out.push({ surah: sn, verse: vn, ar, en });
        }
      }
    } catch { /* offline / blocked — skip word questions */ }
    return out;
  })();
  wordPageCache.set(page, p);
  p.then(o => { if (!o.length) wordPageCache.delete(page); });
  return p;
}
async function fetchWordsForPages(pages: number[]): Promise<WordMeaning[]> {
  return (await Promise.all(pages.map(fetchPageWords))).flat();
}

/* ── Tafsir Ibn Kathir (online, quran.com resource 169) → multiple-choice questions written from that text ──
   Only TODAY's pages are used. The text is fetched per page, the questions are written by the academy's AI function
   (tahleem-ai) strictly from the fetched passage, validated here, and cached per set of pages so a retry the same day
   shows the same pool. Any failure just means this block falls back to the simpler tafseer questions. */
type AiFact = { kind: "reason" | "event" | "word" | "tafseer"; surah: number; verse: number; q: string; qAr?: string; correct: string; wrong: string[] };
const ikTextCache = new Map<number, Promise<{ key: string; text: string }[]>>();
const plainText = (h: string) => h.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#?\w+;/g, " ").replace(/\s+/g, " ").trim();
function fetchIbnKathirPage(page: number): Promise<{ key: string; text: string }[]> {
  const hit = ikTextCache.get(page);
  if (hit) return hit;
  const p = (async () => {
    const out: { key: string; text: string }[] = [];
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15000);
      const r = await fetch(`https://api.quran.com/api/v4/quran/tafsirs/169?page_number=${page}`, { signal: ctrl.signal });
      clearTimeout(t);
      if (!r.ok) return out;
      const j = await r.json();
      for (const e of j?.tafsirs ?? []) {
        const text = plainText(String(e?.text ?? ""));
        if (e?.verse_key && text.length >= 60) out.push({ key: String(e.verse_key), text });
      }
    } catch { /* offline / blocked */ }
    return out;
  })();
  ikTextCache.set(page, p);
  p.then(o => { if (!o.length) ikTextCache.delete(page); });
  return p;
}
async function generateIbnKathirFacts(pages: number[], ayahText: Record<string, string>): Promise<AiFact[]> {
  const cacheKey = `ik_facts_v1_${[...pages].sort((a, b) => a - b).join("-")}`;
  try { const c = JSON.parse(localStorage.getItem(cacheKey) || "null"); if (Array.isArray(c) && c.length >= 3) return c; } catch { /* no cache */ }
  const perPage = await Promise.all(pages.map(fetchIbnKathirPage));
  const entries = perPage.flat().filter(e => ayahText[e.key]);   // only verses that are on today's pages
  if (!entries.length) return [];
  let budget = 12000;
  const src: string[] = [];
  const per = Math.max(900, Math.floor(budget / entries.length));
  for (const e of entries) {
    const t = e.text.slice(0, Math.min(per, 3000));
    if (budget - t.length < 0) break;
    budget -= t.length;
    src.push(`[${e.key}] ${ayahText[e.key].slice(0, 160)}\nIBN KATHIR: ${t}`);
  }
  const system = `You write multiple-choice revision questions for students who are memorising the Qur'an.
Use ONLY the Tafsir Ibn Kathir passages supplied by the user. Never add facts from your own knowledge. If a passage does not contain something, do not ask about it.
Write 8 questions, mixing these kinds, using a kind only when the passages really support it:
- "reason": the reason / occasion of revelation (only when a passage states one)
- "event": a historical event, story or happening a passage describes
- "word": the meaning of an Arabic word or phrase as Ibn Kathir explains it
- "tafseer": the explanation, lesson, ruling or meaning of a verse
Rules: each question names its verse_key ("surah:verse") from the passages; exactly one option is correct according to the passage; the 3 wrong options are plausible but clearly wrong according to the passage and similar in length to the correct one; the question must not give away the answer; keep questions under 28 words and options under 18 words; plain English.
Return ONLY a JSON array, no markdown: [{"kind":"reason|event|word|tafseer","verse_key":"2:255","q":"...","q_ar":"optional short Arabic wording or empty","correct":"...","wrong":["...","...","..."]}]`;
  const prompt = `Passages from Tafsir Ibn Kathir for today's pages:\n\n${src.join("\n\n")}`;
  const call = supabase.functions.invoke("tahleem-ai", { body: { action: "generate", prompt, context: { systemPrompt: system } } });
  const res: any = await Promise.race([call, new Promise<null>(r => setTimeout(() => r(null), 40000))]);
  if (!res || res.error || res.data?.error) return [];
  let raw = String(res.data?.text ?? "").trim().replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  let arr: any[] = [];
  try { arr = JSON.parse(raw); } catch { const m = raw.match(/\[[\s\S]*\]/); try { arr = m ? JSON.parse(m[0]) : []; } catch { arr = []; } }
  const kinds = new Set(["reason", "event", "word", "tafseer"]);
  const out: AiFact[] = [];
  for (const x of Array.isArray(arr) ? arr : []) {
    const [sn, vn] = String(x?.verse_key ?? "").split(":").map(Number);
    const q = String(x?.q ?? "").trim(), correct = String(x?.correct ?? "").trim();
    const wrong = (Array.isArray(x?.wrong) ? x.wrong : []).map((w: any) => String(w ?? "").trim()).filter(Boolean);
    const opts = new Set([correct.toLowerCase(), ...wrong.map((w: string) => w.toLowerCase())]);
    if (!kinds.has(x?.kind) || !sn || !vn || !ayahText[`${sn}:${vn}`] || q.length < 10 || !correct || wrong.length < 3 || opts.size < 4) continue;
    out.push({ kind: x.kind, surah: sn, verse: vn, q: q.slice(0, 300), qAr: x?.q_ar ? String(x.q_ar).slice(0, 200) : undefined, correct: correct.slice(0, 220), wrong: wrong.slice(0, 3).map((w: string) => w.slice(0, 220)) });
  }
  if (out.length >= 3) { try { localStorage.setItem(cacheKey, JSON.stringify(out)); } catch { /* storage full */ } }
  return out;
}

/** Pages the student revised BEFORE today (same ordering rules as the Section B lookback), up to `max`
    picked at random from the most recent 20, so the 2 "earlier" tafseer questions vary day to day. */
function earlierPagesForTafsir(a: Assignment, todayPages: number[], max = 5): number[] {
  const todayFirst = todayPages[0] ?? 1;
  const LOOKBACK = 20;
  let before: number[] = [];
  const pageList = assignmentPageList(a);
  if (pageList) {
    const at = pageList.indexOf(todayFirst);
    before = at > 0 ? pageList.slice(Math.max(0, at - LOOKBACK), at) : [];
  } else {
    const first = a.selected_items?.[0];
    const base = first && a.mode === "juz" ? (JUZ_START_PAGES[first] ?? 1) : 1;
    for (let p = Math.max(base, todayFirst - LOOKBACK); p < todayFirst; p++) if (p >= 1 && p <= 604) before.push(p);
  }
  before = before.filter(p => !todayPages.includes(p));
  for (let i = before.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [before[i], before[j]] = [before[j], before[i]]; }
  return before.slice(0, max);
}

function buildQuestions(results: PageResult[], juzAyahs: Ayah[] = [], tafsir: Record<string, TafsirEntry> = {}, words: WordMeaning[] = [], aiFacts: AiFact[] = []): Question[] {
  const allAyahs = results.flatMap(r => r.ayahs ?? []).filter(a => a && a.text);
  const errorWords = results.flatMap(r => r.errorWords);
  const used = new Set<string>(); // dedup: key = type+promptSlice
  const qs: Question[] = [];
  let id = 0;

  const key = (type: string, text: string) => `${type}::${normalizeArabic(text).slice(0,12)}`;

  // ── helpers ────────────────────────────────────────────────────
  // Full verse text (no waqf marks) — always show complete verses for meaning
  const fullVerse = (ayah: Ayah): string => stripWaqf(ayah.text);
  const pagesForPassage = (passage: Ayah[]): number[] => {
    const fromAyahs = passage.map(a => a.pageNumber).filter((p): p is number => Number.isFinite(p));
    const keys = new Set(passage.map(a => `${a.surah.number}:${a.numberInSurah}`));
    const fromResults = results.filter(r => (r.ayahs ?? []).some(a => keys.has(`${a.surah.number}:${a.numberInSurah}`)))
      .map(r => r.pageNum);
    return [...new Set([...fromAyahs, ...fromResults])].sort((a, b) => a - b);
  };

  // For listen/MCQ: show the COMPLETE current verse as prompt,
  // ask the student to choose the COMPLETE next verse.
  // Never split mid-verse — Quranic meaning is only complete at verse boundaries.

  // MCQ blank: blank ONE word from a snippet (not full verse)
  const makeMcqBlank = (ayah: Ayah, isErr: boolean, pool: Ayah[], sec: "A"|"B"): Question | null => {
    const words = stripWaqf(ayah.text).split(" ").filter(Boolean);
    if (words.length < 4) return null;
    // Pick blank position inside middle of ayah
    const bi = isErr
      ? (() => {
          const idx = words.findIndex(w =>
            errorWords.some(ew => normalizeArabic(w).includes(normalizeArabic(stripWaqf(ew)).slice(0,3)))
          );
          return idx >= 0 ? idx : 1 + Math.floor(Math.random() * (words.length - 2));
        })()
      : 1 + Math.floor(Math.random() * (words.length - 2));
    const cw = words[bi];
    // Show only ±2 words context, not full verse
    const ctxStart = Math.max(0, bi - 2);
    const ctxEnd   = Math.min(words.length, bi + 3);
    const ctxWords = words.slice(ctxStart, ctxEnd).map((w, i) => (ctxStart + i === bi ? "____" : w));
    const ctxText = (ctxStart > 0 ? "…" : "") + ctxWords.join(" ") + (ctxEnd < words.length ? "…" : "");
    if (used.has(key("blank", ctxText))) return null;
    used.add(key("blank", ctxText));
    const wPool = pool.flatMap(a => stripWaqf(a.text).split(" ")).filter(w =>
      w !== cw && normalizeArabic(w).length > 2 && normalizeArabic(w) !== normalizeArabic(cw)
    );
    const wrongs = shuffle([...new Set(wPool)]).slice(0, 3);
    if (wrongs.length < 2) return null;
    const opts = shuffle([cw, ...wrongs]);
    return { id:id++, type:"mcq_blank", section:sec, isErrorFocused:isErr, snippet:true,
      prompt: ctxText,
      promptLabel: `${sec==="A"?"§A Today":"§B Review"} · ${ayah.surah.englishName} ${ayah.numberInSurah}`,
      options: opts, correct: opts.indexOf(cw), correctText: cw };
  };

  // ── MCQ NEXT ─────────────────────────────────────────────────────────────
  // Show the COMPLETE verse[i] as prompt (full meaning preserved).
  // Correct answer = COMPLETE verse[i+1] (the very next verse).
  // Distractors = other complete verses from the pool.
  // Rules:
  //   • Always start from verse beginning — no mid-verse cuts.
  //   • Long verses (>12 words): show first 10 words + "…" so it fits on screen,
  //     but options always show the full next verse.
  const makeMcqNext = (i: number, pool: Ayah[], sec: "A"|"B"): Question | null => {
    if (i >= pool.length - 1) return null;
    const cur  = pool[i];
    const next = pool[i + 1];
    const curFull  = fullVerse(cur);
    const nextFull = fullVerse(next);
    if (used.has(key("next", curFull))) return null;
    used.add(key("next", curFull));
    const distract = shuffle(pool.filter((_,j) => j !== i+1 && j !== i)).slice(0, 3);
    if (distract.length < 2) return null;
    const opts = shuffle([nextFull, ...distract.map(a => fullVerse(a))]);
    return { id:id++, type:"mcq_next", section:sec, snippet:false,
      prompt: curFull,
      promptLabel: `${sec==="A"?"§A Today":"§B Review"} · ${cur.surah.englishName} ${cur.numberInSurah} — What comes after this?`,
      options: opts, correct: opts.indexOf(nextFull), correctText: nextFull };
  };

  // ── MCQ CONTINUATION (error-focused) ─────────────────────────────────────
  // Same as mcq_next but flagged as error-focused for UI colouring.
  const makeMcqContinuation = (i: number, pool: Ayah[], sec: "A"|"B"): Question | null => {
    if (i >= pool.length - 1) return null;
    const cur  = pool[i];
    const next = pool[i + 1];
    const curFull  = fullVerse(cur);
    const nextFull = fullVerse(next);
    if (used.has(key("cont", curFull))) return null;
    used.add(key("cont", curFull));
    const distract = shuffle(pool.filter((_,j) => j !== i+1 && j !== i)).slice(0, 3);
    if (distract.length < 2) return null;
    const opts = shuffle([nextFull, ...distract.map(a => fullVerse(a))]);
    return { id:id++, type:"mcq_continuation", section:sec, isErrorFocused:true, snippet:false,
      prompt: curFull,
      promptLabel: `§A Error Area · ${cur.surah.englishName} ${cur.numberInSurah} — What comes after this?`,
      options: opts, correct: opts.indexOf(nextFull), correctText: nextFull };
  };

  // ── RECORD CONTINUE ────────────────────────────────────────────────────────
  // Show complete verse[i] as prompt, student recites verse[i+1] from memory.
  // IMPORTANT: the expected answer must match exactly what the prompt asks for
  // ("recite the next verse" — singular). Previously this also required the
  // verse AFTER that to be recited, so a student who correctly recited only the
  // next verse (as instructed) was scored ~50% even with a perfect transcript.
  const makeRecordContinue = (i: number, pool: Ayah[], sec: "A"|"B", isErr=false): Question | null => {
    if (i >= pool.length - 1) return null;
    const cur  = pool[i];
    const next = pool[i + 1];
    if (next.surah.number !== cur.surah.number) return null;
    const curFull = fullVerse(cur);
    if (used.has(key("rec", curFull))) return null;
    const candidates: Ayah[] = [];
    for (let j = i + 1; j < pool.length && candidates.length < 5; j++) {
      if (pool[j].surah.number !== cur.surah.number) break;
      candidates.push(pool[j]);
    }
    if (!candidates.length) return null;
    const count = 1 + Math.floor(Math.random() * candidates.length);
    const passage = candidates.slice(0, count);
    const expected = passage.map(fullVerse).join(" ");
    used.add(key("rec", curFull));
    return { id:id++, type:"record_continue", section:sec, isErrorFocused:isErr, snippet:false, passageType:"continuation",
      listenText: curFull, listenGlobalNum: cur.number, listenAyahNum: cur.numberInSurah, listenSurahNum: cur.surah.number,
      prompt: curFull,
      promptLabel: `${sec==="A"?"§A Today":"§B Previous memorisation"} · ${cur.surah.englishName} ${cur.numberInSurah} — Continue for ${count} verse${count===1?"":"s"}`,
      options: [], correct: -1, correctText: expected, revealAyahs: passage,
      revealPageNumbers: pagesForPassage(passage),
      recordPrompt: `Continue from this point and recite the next ${count} complete verse${count===1?"":"s"}` };
  };

  // Reverse recall: the displayed cue is the END of the requested passage.
  // The student must retrieve the preceding verses in their normal Qur'anic order.
  const makeRecordBefore = (anchorIndex: number, pool: Ayah[]): Question | null => {
    if (anchorIndex <= 0 || anchorIndex >= pool.length) return null;
    const anchor = pool[anchorIndex];
    const candidates: Ayah[] = [];
    for (let j = anchorIndex - 1; j >= 0 && candidates.length < 3; j--) {
      if (pool[j].surah.number !== anchor.surah.number) break;
      candidates.unshift(pool[j]);
    }
    if (!candidates.length) return null;
    const count = 1 + Math.floor(Math.random() * candidates.length);
    const passage = candidates.slice(-count);
    const cue = fullVerse(anchor);
    if (used.has(key("reverse", cue))) return null;
    used.add(key("reverse", cue));
    return { id:id++, type:"record_continue", section:"B", snippet:false,
      listenText: cue, listenGlobalNum: anchor.number, listenAyahNum: anchor.numberInSurah, listenSurahNum: anchor.surah.number,
      prompt: cue,
      promptLabel: `§B Reverse recall · ${anchor.surah.englishName} ${anchor.numberInSurah} — What comes before?`,
      options: [], correct:-1, correctText: passage.map(fullVerse).join(" "),
      revealAyahs: passage, revealPageNumbers: pagesForPassage(passage),
      recordPrompt: `The displayed verse is your ending cue. Recite the ${count} complete verse${count===1?"":"s"} immediately before it, in the correct order` };
  };

  // ── LISTEN + CHOOSE ────────────────────────────────────────────────────────
  // Play the COMPLETE verse[i] via audio (reciter reads the whole verse).
  // Student chooses the COMPLETE verse[i+1] from 4 options.
  // This is the correct design: hear a full verse → identify what follows.
  const makeListenChoose = (i: number, pool: Ayah[], sec: "A"|"B"): Question | null => {
    if (i >= pool.length - 1) return null;   // need i+1
    const ayah = pool[i];
    const next  = pool[i + 1];
    const curFull  = fullVerse(ayah);
    const nextFull = fullVerse(next);
    if (used.has(key("listen", curFull))) return null;
    used.add(key("listen", curFull));
    if (!nextFull) return null;
    const distract = shuffle(pool.filter((_,j) => j !== i && j !== i+1)).slice(0, 3);
    if (distract.length < 2) return null;
    const opts = shuffle([nextFull, ...distract.map(a => fullVerse(a))]);
    return { id:id++, type:"listen_choose", section:sec, snippet:false,
      listenText: curFull,
      listenGlobalNum: ayah.number,            // global 1-6236 — fallback CDN key
      listenAyahNum: ayah.numberInSurah,        // in-surah verse number
      listenSurahNum: ayah.surah.number,
      prompt: curFull,
      promptLabel: `${sec==="A"?"§A Today":"§B Review"} · 👂 Listen to the verse — what comes next?`,
      options: opts, correct: opts.indexOf(nextFull), correctText: nextFull,
      recordPrompt: undefined };
  };

  // ── LISTEN + RECITE ────────────────────────────────────────────────────────
  // The reciter (Alafasy) plays verse[from]; the student recites the verse that follows (or, for error-focused questions,
  // the reciter plays the verse BEFORE the verse the student got wrong, so they must recite that very verse).
  const makeListenRecord = (from: number, pool: Ayah[], sec: "A"|"B", isErr=false): Question | null => {
    if (from < 0 || from >= pool.length - 1) return null;
    const cur = pool[from], next = pool[from + 1];
    if (next.surah.number !== cur.surah.number) return null;
    const curFull = fullVerse(cur), nextFull = fullVerse(next);
    if (!nextFull || used.has(key("lrec", curFull))) return null;
    used.add(key("lrec", curFull));
    const candidates: Ayah[] = [];
    for (let j = from + 1; j < pool.length && candidates.length < 3; j++) {
      if (pool[j].surah.number !== cur.surah.number) break;
      candidates.push(pool[j]);
    }
    if (!candidates.length) return null;
    const count = 1 + Math.floor(Math.random() * candidates.length);
    const passage = candidates.slice(0, count);
    const expected = passage.map(fullVerse).join(" ");
    return { id:id++, type:"listen_record", section:sec, isErrorFocused:isErr, snippet:false,
      listenText: curFull, listenGlobalNum: cur.number, listenAyahNum: cur.numberInSurah, listenSurahNum: cur.surah.number,
      prompt: curFull,
      promptLabel: `${sec==="A"?"§A Today":"§B Previous memorisation"} · ${cur.surah.englishName} ${cur.numberInSurah} → ${passage[0].numberInSurah} (+${count-1})`,
      options: [], correct: -1, correctText: expected, revealAyahs: passage,
      revealPageNumbers: pagesForPassage(passage),
      recordPrompt: `Listen to the reciter, then recite the next ${count} complete verse${count===1?"":"s"} from memory` };
  };

  // ── QUESTION POOL ────────────────────────────────────────────────────────────
  // The final test is deliberately capped at 10 questions (see selection below).
  const spread = <T,>(arr: T[], n: number): T[] => {
    if (!arr.length || n <= 0) return [];
    const step = Math.max(1, Math.floor(arr.length / n));
    const off = Math.floor(Math.random() * Math.min(step, arr.length));
    const out: T[] = [];
    for (let i = off; i < arr.length && out.length < n; i += step) out.push(arr[i]);
    return out;
  };
  const errorAyahs = allAyahs.filter(a =>
    errorWords.some(ew => normalizeArabic(a.text).includes(normalizeArabic(stripWaqf(ew)).slice(0,3)))
  );
  const nLR = () => qs.filter(q=>q.type==="listen_record").length;

  // 1) LISTEN + RECITE ×5 — up to 2 aimed at the student's weak verses (reciter plays the verse before, student recites the weak one),
  //    the rest spread over today's pages; if today's pages are too short, filled from the review pages.
  for (const a of shuffle(errorAyahs)) {
    if (qs.filter(q=>q.type==="listen_record"&&q.isErrorFocused).length >= 2) break;
    const idx = allAyahs.indexOf(a);
    if (idx < 0) continue;
    const q = (idx > 0 ? makeListenRecord(idx - 1, allAyahs, "A", true) : null) ?? makeListenRecord(idx, allAyahs, "A", true);
    if (q) qs.push(q);
  }
  for (const i of spread(allAyahs.map((_,i)=>i), 12)) {
    if (nLR() >= 5) break;
    const q = makeListenRecord(i, allAyahs, "A", false);
    if (q) qs.push(q);
  }
  if (nLR() < 5 && juzAyahs.length >= 3) {
    for (const i of spread(juzAyahs.map((_,i)=>i), 12)) {
      if (nLR() >= 5) break;
      const q = makeListenRecord(i, juzAyahs, "B");
      if (q) qs.push(q);
    }
  }

  // Pure memory continuation: randomly chosen 1–3 verse passages, without reciter audio.
  let memoryToday = 0;
  for (const a of shuffle(errorAyahs)) {
    if (memoryToday >= 1) break;
    const idx = allAyahs.indexOf(a);
    const q = idx > 0 ? makeRecordContinue(idx - 1, allAyahs, "A", true) : null;
    if (q) { qs.push(q); memoryToday++; }
  }
  for (const i of spread(allAyahs.map((_,i)=>i), 16)) {
    if (memoryToday >= 2) break;
    const q = makeRecordContinue(i, allAyahs, "A", false);
    if (q) { qs.push(q); memoryToday++; }
  }
  let memoryPrevious = 0;
  for (const i of spread(juzAyahs.map((_,i)=>i), 14)) {
    if (memoryPrevious >= 2) break;
    const q = makeRecordContinue(i, juzAyahs, "B", false);
    if (q) { qs.push(q); memoryPrevious++; }
  }
  // One reverse-recall question from earlier memorisation, plus a page-boundary continuation.
  for (const i of shuffle(juzAyahs.map((_,i)=>i)).slice(0, 24)) {
    const q = makeRecordBefore(i, juzAyahs);
    if (q) { qs.push(q); break; }
  }
  const pageOfAyah = (a: Ayah) => results.find(r =>
    r.ayahs?.some(x => x.surah.number === a.surah.number && x.numberInSurah === a.numberInSurah)
  )?.pageNum;
  const boundaryIndex = allAyahs.findIndex((a, i) =>
    i < allAyahs.length - 1 &&
    a.surah.number === allAyahs[i + 1].surah.number &&
    pageOfAyah(a) !== pageOfAyah(allAyahs[i + 1])
  );
  if (boundaryIndex >= 0) {
    const boundaryQ = makeRecordContinue(boundaryIndex, allAyahs, "A", false);
    if (boundaryQ) qs.push(boundaryQ);
  }

  // Long-form recall: complete the remainder of a printed page from a named starting ayah.
  // The previous ayah is played as the cue; the hidden target begins at the requested ayah.
  const pageRows = results.filter(r => (r.ayahs ?? []).length >= 4).slice().sort((a,b)=>a.pageNum-b.pageNum);
  const makePageTask = (rowIndex:number, crossPage:boolean): Question | null => {
    const row = pageRows[rowIndex];
    const pageAyahs = (row?.ayahs ?? []).filter(a=>a?.text);
    if (!row || pageAyahs.length < 5) return null;
    const startMin = 1;
    const startMax = Math.min(4, pageAyahs.length - 2);
    const startAt = startMin + Math.floor(Math.random() * (startMax - startMin + 1));
    const cue = pageAyahs[startAt - 1];
    let passage = pageAyahs.slice(startAt);
    let nextPageNum: number | null = null;
    let nextCount = 0;
    if (crossPage) {
      const nextRow = pageRows[rowIndex + 1];
      if (!nextRow || nextRow.pageNum !== row.pageNum + 1) return null;
      const nextAyahs = (nextRow.ayahs ?? []).filter(a=>a?.text);
      if (!nextAyahs.length) return null;
      nextCount = Math.min(nextAyahs.length, 1 + Math.floor(Math.random() * Math.min(5, nextAyahs.length)));
      passage = [...passage, ...nextAyahs.slice(0,nextCount)];
      nextPageNum = nextRow.pageNum;
    }
    if (!passage.length || !cue) return null;
    const first = passage[0];
    const pageLabel = crossPage
      ? `Complete page ${row.pageNum}, then continue with the first ${nextCount} verse${nextCount===1?"":"s"} of page ${nextPageNum}`
      : `Complete the remainder of page ${row.pageNum}`;
    const prompt = crossPage
      ? `After the cue, begin at ${first.surah.englishName} ${first.numberInSurah}; complete page ${row.pageNum}, then recite the next ${nextCount} verse${nextCount===1?"":"s"} on page ${nextPageNum}.`
      : `After the cue, begin at ${first.surah.englishName} ${first.numberInSurah} and complete the rest of page ${row.pageNum}.`;
    return {
      id:id++, type:"record_continue", section:"A", snippet:false,
      passageType:crossPage?"cross_page":"page_completion",
      listenText:fullVerse(cue), listenGlobalNum:cue.number,
      listenAyahNum:cue.numberInSurah, listenSurahNum:cue.surah.number,
      prompt:fullVerse(cue),
      promptLabel:`§A ${crossPage?"Page transition":"Full-page recall"} · ${pageLabel}`,
      options:[], correct:-1, correctText:passage.map(fullVerse).join(" "),
      revealAyahs:passage, revealPageNumbers:pagesForPassage(passage),
      recordPrompt:prompt,
    };
  };

  if (pageRows.length) {
    // Use separate pages where possible so the two longer exercises do not test the same passage twice.
    const crossCandidates = pageRows.slice(0,-1).map((row,i)=>({row,i}))
      .filter(({row,i})=>pageRows[i+1]?.pageNum===row.pageNum+1);
    if (crossCandidates.length) {
      const chosen = crossCandidates[Math.floor(Math.random()*crossCandidates.length)];
      const q = makePageTask(chosen.i,true);
      if (q) qs.push(q);
    }
    const completionIndex = pageRows.length > 1 ? pageRows.length - 1 : 0;
    const completion = makePageTask(completionIndex,false);
    if (completion) qs.push(completion);
  }

  // 2) FILL IN THE GAP ×2 (error areas first)
  const blankSrc = errorAyahs.length ? [...shuffle(errorAyahs), ...shuffle(allAyahs)] : shuffle(allAyahs);
  for (const a of blankSrc) {
    if (qs.filter(q=>q.type==="mcq_blank").length >= 2) break;
    const q = makeMcqBlank(a, errorAyahs.includes(a), allAyahs, "A");
    if (q) qs.push(q);
  }

  // 3) WHAT COMES NEXT ×3 across today's pages
  for (const i of spread(allAyahs.map((_,i)=>i), 8)) {
    if (qs.filter(q=>q.type==="mcq_next").length >= 3) break;
    const q = makeMcqNext(i, allAyahs, "A");
    if (q) qs.push(q);
  }
  if (qs.filter(q=>q.type==="mcq_next").length < 3 && juzAyahs.length >= 3) {
    for (const i of spread(juzAyahs.map((_,i)=>i), 8)) {
      if (qs.filter(q=>q.type==="mcq_next").length >= 3) break;
      const q = makeMcqNext(i, juzAyahs, "B");
      if (q) qs.push(q);
    }
  }

  // ── TAFSEER — exactly 5 questions when material exists: 3 from today's pages, 2 from prior revised pages.
  // Arabic is the primary language for the question, tafseer text and answer choices; English is supporting translation.
  const tafQs: Question[] = [];
  {
    const keyOf = (a: Ayah) => `${a.surah.number}:${a.numberInSurah}`;
    const clip = (t: string, max: number) => {
      const x = t.replace(/\\s+/g, " ").trim();
      if (x.length <= max) return x;
      const cut = x.slice(0, max); const sp = cut.lastIndexOf(" ");
      return cut.slice(0, sp > 40 ? sp : max).trim() + "…";
    };
    const usable = (t?: TafsirEntry) => !!t && t.ar.length >= 25 && t.en.length >= 15;
    const todayPool = allAyahs.filter(a => usable(tafsir[keyOf(a)]) && !tafsir[keyOf(a)]?.prev);
    const prevPool: Ayah[] = Object.values(tafsir)
      .filter(t => t.prev && usable(t) && t.text && t.surahNum && t.verse)
      .map(t => ({ number:0, numberInSurah:t.verse!, text:t.text!,
        surah:{ number:t.surahNum!, name:"", englishName:t.surahName || `Surah ${t.surahNum}` } }));
    const unique = (pool: Ayah[]) => {
      const seen = new Set<string>();
      return pool.filter(a => { const k=keyOf(a); if(seen.has(k)) return false; seen.add(k); return true; });
    };
    const today = shuffle(unique(todayPool)).slice(0, 3);
    const previous = shuffle(unique(prevPool).filter(a => !today.some(x => keyOf(x)===keyOf(a)))).slice(0, 2);
    // Keep the source balance honest: exactly three from today's assigned pages and up to
    // two only from previously revised pages. On a first day, do not mislabel today's verses as previous.
    const picks: {a:Ayah; prev:boolean}[] = [
      ...today.map(a=>({a,prev:false})),
      ...previous.map(a=>({a,prev:true})),
    ];
    picks.forEach(({a,prev}, n) => {
      const t = tafsir[keyOf(a)];
      if (!usable(t)) return;
      const source = prev ? prevPool : todayPool;
      let distractors = shuffle(unique(source).filter(x=>keyOf(x)!==keyOf(a))).slice(0,3);
      if (distractors.length < 3) {
        const all = unique([...todayPool,...prevPool]).filter(x=>keyOf(x)!==keyOf(a) && !distractors.some(d=>keyOf(d)===keyOf(x)));
        distractors = [...distractors,...shuffle(all)].slice(0,3);
      }
      if (distractors.length < 2) return;
      const askAboutVerse = n % 2 === 0;
      const label = `${prev ? "§B Previous pages" : "§A Today's pages"} · Tafseer · ${a.surah.englishName} ${a.numberInSurah}`;
      if (askAboutVerse) {
        const correctText = clip(t.ar,170);
        const opts = shuffle([{ar:correctText,en:clip(t.en,150)},...distractors.map(o=>{
          const x=tafsir[keyOf(o)]!; return {ar:clip(x.ar,170),en:clip(x.en,150)};
        })]);
        tafQs.push({id:id++,type:"tafsir_verse",section:prev?"B":"A",snippet:false,
          prompt:fullVerse(a),promptLabel:label,
          promptAr:"مَا تَفْسِيرُ هَذِهِ الْآيَةِ؟",promptEn:"What is the tafseer of this verse?",
          options:opts.map(o=>o.ar),optionsEn:opts.map(o=>o.en),
          correct:opts.findIndex(o=>o.ar===correctText),correctText});
      } else {
        const correctText = fullVerse(a);
        const opts = shuffle([{ar:correctText,en:clip(t.en,150)},...distractors.map(o=>{
          const x=tafsir[keyOf(o)]!; return {ar:fullVerse(o),en:clip(x.en,150)};
        })]);
        tafQs.push({id:id++,type:"tafsir_meaning",section:prev?"B":"A",snippet:false,
          prompt:clip(t.ar,220),promptSubEn:clip(t.en,200),promptLabel:label,
          promptAr:"أَيُّ آيَةٍ يُوَضِّحُهَا هَذَا التَّفْسِيرُ؟",promptEn:"Which verse does this tafseer explain?",
          options:opts.map(o=>o.ar),optionsEn:opts.map(o=>o.en),
          correct:opts.findIndex(o=>o.ar===correctText),correctText});
      }
    });
  }

  // ── KNOWLEDGE: reason of revelation / major events / tafseer facts, and meanings of words ──
  const factQs: Question[] = [];
  if (aiFacts.length >= 3) {
    // Ibn Kathir questions for today's pages (reason of revelation / events / word meanings / tafseer)
    const KIND_AI: Record<string, string> = { reason: "Reason of revelation", event: "Major event", word: "Meaning of the word", tafseer: "Tafseer — Ibn Kathir" };
    // keep a spread of kinds: one of each kind first (reason / event / word / tafseer), then 3 in total
    const pool = shuffle(aiFacts);
    const picked: AiFact[] = [];
    for (const k of ["reason", "event", "word", "tafseer"]) { const f = pool.find(x => x.kind === k && !picked.includes(x)); if (f) picked.push(f); }
    for (const f of pool) { if (picked.length >= 3) break; if (!picked.includes(f)) picked.push(f); }
    for (const f of picked.slice(0, 3)) {
      const opts = shuffle([f.correct, ...f.wrong]);
      const surahName = SURAHS.find(x => x.num === f.surah)?.name ?? `Surah ${f.surah}`;
      factQs.push({ id: id++, type: "quiz_fact", section: "A", snippet: false, prompt: "",
        promptLabel: `§A ${KIND_AI[f.kind]} · ${surahName} ${f.verse}`,
        promptEn: f.q, promptAr: f.qAr, options: opts, correct: opts.indexOf(f.correct), correctText: f.correct });
    }
  } else {
    const inPages = new Set<string>(allAyahs.map(a => `${a.surah.number}:${a.numberInSurah}`));
    const inEarlier = new Set<string>(Object.values(tafsir).filter(t => t.prev && t.surahNum && t.verse).map(t => `${t.surahNum}:${t.verse}`));
    const covers = (set: Set<string>, k: { s: number; from: number; to: number }) => { for (let v = k.from; v <= k.to; v++) if (set.has(`${k.s}:${v}`)) return true; return false; };
    const KIND_LABEL: Record<string, string> = { reason: "Reason of revelation", event: "Major event", tafseer: "Tafseer" };
    const todayHits = KNOWLEDGE.filter(k => covers(inPages, k));
    const earlierHits = KNOWLEDGE.filter(k => !covers(inPages, k) && covers(inEarlier, k));
    const chosen = [
      ...shuffle(todayHits).slice(0, earlierHits.length ? 1 : 2),
      ...shuffle(earlierHits).slice(0, 1),
    ];
    for (const k of chosen) {
      const opts = shuffle([k.correct, ...k.wrong]);
      const surahName = SURAHS.find(x => x.num === k.s)?.name ?? `Surah ${k.s}`;
      factQs.push({ id: id++, type: "quiz_fact", section: earlierHits.includes(k) ? "B" : "A", snippet: false, prompt: "",
        promptLabel: `${earlierHits.includes(k) ? "§B Previous memorisation" : "§A Today"} · ${KIND_LABEL[k.kind]} · ${surahName} ${k.from}${k.to > k.from ? "–" + k.to : ""}`,
        promptEn: k.q, promptAr: k.qAr, options: opts, correct: opts.indexOf(k.correct), correctText: k.correct });
    }
    // meanings of words, taken word-by-word from today's pages (and earlier pages to fill up to 4 in total)
    const STOP = new Set(["and","the","in","of","from","that","is","are","he","they","you","we","i","to","on","for","with","not","no","indeed","then","so","who","which","what","this","these","those","his","her","their","your","our","him","them","us","me","a","an","it","but","or","by","if","when","except","upon","over","unto","into"]);
    const good = (w: WordMeaning) => w.en.length > 2 && !STOP.has(w.en.toLowerCase()) && normalizeArabic(w.ar).length >= 3;
    const uniq = (arr: WordMeaning[]) => { const seen = new Set<string>(); return arr.filter(w => { const k = normalizeArabic(w.ar); if (seen.has(k) || seen.has("en:" + w.en.toLowerCase())) return false; seen.add(k); seen.add("en:" + w.en.toLowerCase()); return true; }); };
    const poolAll = uniq(words.filter(good));
    const needWords = Math.max(0, 3 - factQs.length);
    const previousWord = shuffle(poolAll.filter(w => w.prev)).slice(0, 1);
    const todayWords = shuffle(poolAll.filter(w => !w.prev)).slice(0, Math.max(0, needWords - previousWord.length));
    const wordPicks = [...todayWords, ...previousWord].slice(0, needWords);
    for (const w of wordPicks) {
      const wrongs = shuffle(poolAll.filter(x => x.en.toLowerCase() !== w.en.toLowerCase())).slice(0, 3).map(x => x.en);
      if (wrongs.length < 3) continue;
      const opts = shuffle([w.en, ...wrongs]);
      const surahName = SURAHS.find(x => x.num === w.surah)?.name ?? `Surah ${w.surah}`;
      factQs.push({ id: id++, type: "quiz_fact", section: "A", snippet: false, prompt: w.ar,
        promptLabel: `§A Meaning of the word · ${surahName} ${w.verse}${w.prev ? " · earlier page" : ""}`,
        promptEn: "What does this word mean?", promptAr: "ما معنى هذه الكلمة؟",
        options: opts, correct: opts.indexOf(w.en), correctText: w.en });
    }
  }

  factQs.splice(3);   // never more than 3 knowledge questions
  const sA = shuffle(qs.filter(q=>q.section==="A"));
  const sB = shuffle(qs.filter(q=>q.section==="B"));
  const recitationQs = shuffle([...sA, ...sB].filter(q => isRecType(q)));
  const recognitionQs = shuffle([...sA, ...sB].filter(q =>
    !isRecType(q) && (q.type === "mcq_blank" || q.type === "mcq_next" ||
      q.type === "mcq_continuation" || q.type === "listen_choose")
  ));
  const knowledgeQs = shuffle([...tafQs, ...factQs]);
  const remainingQs = shuffle([...sA, ...sB, ...tafQs, ...factQs].filter(q =>
    !isRecType(q) && !recognitionQs.includes(q) && !knowledgeQs.includes(q)
  ));

  // A student must never be asked to recite the same target ayah twice in one test.
  // Track the actual requested ayahs (not just the cue verse) across all spoken-answer questions.
  const selected: Question[] = [];
  const spokenAyahs = new Set<string>();
  const addUnique = (q: Question) => {
    if (selected.includes(q)) return false;
    const keys = (q.revealAyahs ?? []).map(a => `${a.surah.number}:${a.numberInSurah}`);
    if (keys.some(k => spokenAyahs.has(k))) return false;
    keys.forEach(k => spokenAyahs.add(k));
    selected.push(q);
    return true;
  };
  const take = (pool: Question[], limit: number) => {
    let count = 0;
    for (const q of pool) {
      if (selected.length >= 10 || count >= limit) break;
      if (addUnique(q)) count++;
    }
  };

  // The test has a fixed learning balance: five tafseer questions, then five spoken recitation tasks.
  // Prioritise the page-completion and page-transition exercises before shorter continuation prompts.
  take(shuffle(tafQs), 5);
  take(recitationQs.filter(q=>q.passageType==="page_completion"), 1);
  take(recitationQs.filter(q=>q.passageType==="cross_page"), 1);
  take(shuffle(recitationQs.filter(q=>!q.passageType || q.passageType==="continuation")), 3);
  if (selected.length < 10) take(recognitionQs, 10 - selected.length);
  if (selected.length < 10) take(shuffle(factQs), 10 - selected.length);
  return selected.slice(0, 10).map((q, i) => ({ ...q, id: i + 1 }));
}


/* ── Per-question timer — time limit scales with question complexity ──────
   MCQ "what comes next"/"fill blank" questions just need recognition, so they
   get less time. Listen questions need time to hear the audio first. Record
   questions need the most time since the student must recall and recite from
   memory (and longer still for error-focused / continuation questions, which
   tend to be harder). */
function questionTimeLimit(q: Question): number {
  switch (q.type) {
    case "mcq_blank":        return 20;                     // single-word recognition
    case "mcq_next":         return 25;                     // recognise the next full verse
    case "mcq_continuation": return 30;                     // harder — error-focused area
    case "listen_record":    return Math.min(100, (q.isErrorFocused ? 35 : 30) + (q.revealAyahs?.length ?? 1) * 18);
    case "listen_choose":    return 30;                     // clock only starts AFTER the audio has played once
    case "quiz_fact":         return 35;                     // short English options
    case "tafsir_verse":
    case "tafsir_meaning":   return 45;                     // read Arabic + English options
    case "record_continue":  { const words = normalizeArabic(q.correctText || "").split(/\s+/).filter(Boolean).length; return Math.min(240, Math.max(55, 35 + Math.ceil(words * 0.55))); }
    case "record_complete":  return 75;                     // multi-verse recall + recite
    default:                 return 30;
  }
}

/* ── Encouragement messages ─────────────────────────────────────── */
const RETRY_MSGS = [
  "لا تستسلم! Take a breath, read the page again carefully, then recite once more. You can do it! 💪",
  "Every Hafidh has moments of struggle — this is yours to overcome. Review the verses and try again.",
  "Allah loves effort. Re-read the page with your full attention, then recite boldly.",
  "Patience brings success. Look at the words once more and recite with confidence.",
  "Great hifdh is built one patient attempt at a time. Review, focus, and try again!",
];
const HADITHS = [
  {ar:"خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ", en:"The best among you are those who learn the Qur'an and teach it.", ref:"Sahih Bukhari 5027"},
  {ar:"اقْرَؤُوا الْقُرْآنَ فَإِنَّهُ يَأْتِي يَوْمَ الْقِيَامَةِ شَفِيعًا لِأَصْحَابِهِ", en:"Recite the Qur'an, for it will come as an intercessor on the Day of Resurrection.", ref:"Sahih Muslim 804"},
  {ar:"الْمَاهِرُ بِالْقُرْآنِ مَعَ السَّفَرَةِ الْكِرَامِ الْبَرَرَةِ", en:"The one proficient in the Qur'an will be with the noble, righteous scribes.", ref:"Sahih Bukhari 4937"},
];

/* ── Utility formatting ─────────────────────────────────────────── */
function fmtSecs(s:number): string {
  if(s<60) return `${s}s`;
  return `${Math.floor(s/60)}m ${s%60}s`;
}
function fmtDate(d:string): string {
  return new Date(d+"T00:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"});
}
/** score colours that stay readable on the dark-green cards */
function onDark(s:number): string {
  return s>=80?"#86efac":s>=60?"#fde68a":"#fca5a5";
}
function scoreColor(s:number): string {
  return s>=80?"#16a34a":s>=60?"#d97706":"#dc2626";
}

/* ══════════════════════════════════════════════════════════════════
   SESSION OVERLAY — full-screen recitation session
═══════════════════════════════════════════════════════════════════*/

/* ═══════════════════════════════════════════════════════════════
   FULL AUDIO PLAYER — seekable, shows duration
═══════════════════════════════════════════════════════════════ */
// ─────────────────────────────────────────────────────────────────────────────
// FullAudioPlayer — feature-rich player for student recitation playback.
//
// Uses `new Audio()` (HTMLAudioElement outside React DOM) to avoid the
// ref-timing race that caused silent playback on Android after mic recording
// flipped the audio session to earpiece mode.  RAF-based progress gives smooth
// seek bar updates.  Speed control + ±15 s skip match standard player UX.
// ─────────────────────────────────────────────────────────────────────────────
function FullAudioPlayer({ url, label = "Your Recitation", miniHost }: { url: string; label?: string;
  /** Optional element to show a slim sticky mini-player in once this card has scrolled out of view. */
  miniHost?: HTMLElement | null }) {
  // ── AudioContext-based player ─────────────────────────────────────────────
  // We deliberately avoid HTMLAudioElement for post-recording playback on Android.
  // After getUserMedia(), Android Chrome locks the audio session to
  // MODE_IN_COMMUNICATION (earpiece). HTMLAudioElement.play() is silent even though
  // the UI shows playback — this persists even after createMediaElementSource tricks.
  //
  // The ONLY 100% reliable fix: decode the blob into PCM and play via
  // AudioBufferSourceNode. AudioContext.destination ALWAYS maps to STREAM_MUSIC
  // (loudspeaker) on Android, completely bypassing the communication audio route.
  //
  // For remote URLs (signed storage URLs) we fetch the bytes first, then decode.
  // ─────────────────────────────────────────────────────────────────────────

  const ctxRef    = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const gainRef   = useRef(1);       // voice booster (plain gain, no compressor)
  const startedAtRef  = useRef<number>(0);   // ctx.currentTime when playback started
  const offsetRef     = useRef<number>(0);   // seconds into buffer at last pause
  const rafRef        = useRef<number | null>(null);

  const [playing,  setPlaying]  = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [curTime,  setCurTime]  = useState(0);
  const [loaded,   setLoaded]   = useState(false);
  const [error,    setError]    = useState(false);
  const [speed,    setSpeed]    = useState(1);
  const speedRef = useRef(1);       // always-current speed for the RAF loop / position maths

  // Sticky mini-player: when the big card scrolls out of view, the same controls stay on screen as a slim bar.
  const rootRef = useRef<HTMLDivElement>(null);
  const [offscreen, setOffscreen] = useState(false);
  useEffect(() => {
    const el = rootRef.current;
    if (!miniHost || !el || typeof IntersectionObserver === "undefined") { setOffscreen(false); return; }
    const io = new IntersectionObserver(([e]) => setOffscreen(e.intersectionRatio < 0.2), { threshold: [0, 0.2, 0.5, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, [miniHost]);

  const getCtx = () => {
    if (!ctxRef.current || ctxRef.current.state === "closed") {
      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      ctxRef.current = new AudioCtx();
    }
    return ctxRef.current;
  };

  const stopRAF = useCallback(() => {
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
  }, []);

  const startRAF = useCallback((ctx: AudioContext, buffer: AudioBuffer) => {
    const tick = () => {
      const elapsed = (ctx.currentTime - startedAtRef.current) * speedRef.current;
      const current = Math.min(offsetRef.current + elapsed, buffer.duration);
      setCurTime(current);
      setProgress(buffer.duration > 0 ? current / buffer.duration : 0);
      if (current < buffer.duration) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        // Reached end
        setPlaying(false);
        setCurTime(0); setProgress(0);
        offsetRef.current = 0;
        stopRAF();
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [speed, stopRAF]);

  const stopSource = useCallback(() => {
    if (sourceRef.current) {
      try { sourceRef.current.stop(); } catch {}
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
  }, []);

  // Load + decode audio whenever URL changes
  useEffect(() => {
    setLoaded(false); setError(false); setPlaying(false);
    setProgress(0); setCurTime(0); setDuration(0);
    stopRAF(); stopSource();
    offsetRef.current = 0;
    bufferRef.current = null;
    if (!url) return;

    let cancelled = false;
    (async () => {
      try {
        let arrayBuf: ArrayBuffer;

        if (url.startsWith("blob:")) {
          // Blob URLs can only be fetched if they were created in this same
          // page session. A revoked/stale blob URL throws a NetworkError.
          // We catch that specifically and set error so the UI can show a
          // helpful message instead of crashing.
          try {
            const resp = await fetch(url);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            arrayBuf = await resp.arrayBuffer();
          } catch (blobErr) {
            // Blob URL is stale (page was refreshed / navigated away).
            // Show a soft error — don't crash the rest of the session.
            if (!cancelled) {
              console.warn("FullAudioPlayer: blob URL no longer valid (page refreshed?):", blobErr);
              setError(true);
            }
            return;
          }
        } else {
          // Remote https: URL — normal fetch
          const resp = await fetch(url);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          arrayBuf = await resp.arrayBuffer();
        }

        if (cancelled) return;
        // Decode offline: opens no audio output while the mic is still being released (keeps the speaker route clean).
        const decoded = await decodeForPlayback(arrayBuf);
        if (cancelled) return;
        bufferRef.current = decoded;
        gainRef.current = playbackGainFor(decoded);
        setDuration(decoded.duration);
        setLoaded(true);
      } catch (e) {
        if (!cancelled) { console.warn("FullAudioPlayer decode error:", e); setError(true); }
      }
    })();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRAF(); stopSource();
      ctxRef.current?.close().catch(() => {});
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = async () => {
    const buffer = bufferRef.current;
    if (!buffer) return;

    if (playing) {
      // Pause: record current offset so resume starts from here
      const ctx = getCtx();
      const elapsed = (ctx.currentTime - startedAtRef.current) * speedRef.current;
      offsetRef.current = Math.min(offsetRef.current + elapsed, buffer.duration);
      stopSource(); stopRAF();
      setPlaying(false);
    } else {
      // Play (or resume). A brand-new AudioContext every time, opened inside this tap, always plays through the
      // LOUDSPEAKER — one created earlier (right after recording) can stay stuck on the earpiece/call route.
      stopSource(); // clean up any lingering source
      const ctx = await freshPlaybackContext(ctxRef.current);
      ctxRef.current = ctx;

      // If at end, restart from beginning
      if (offsetRef.current >= buffer.duration - 0.05) offsetRef.current = 0;

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = speedRef.current;
      // Voice booster only: a plain gain (peak-safe), no compressor.
      const gain = ctx.createGain();
      gain.gain.value = gainRef.current;
      src.connect(gain); gain.connect(ctx.destination);
      src.onended = () => {
        // Only reset if this source wasn't manually stopped
        if (sourceRef.current === src) {
          stopRAF();
          setPlaying(false);
          setCurTime(0); setProgress(0);
          offsetRef.current = 0;
          sourceRef.current = null;
        }
      };
      src.start(0, offsetRef.current);
      sourceRef.current = src;
      startedAtRef.current = ctx.currentTime;
      setPlaying(true);
      startRAF(ctx, buffer);
    }
  };

  const skip = (secs: number) => {
    const buffer = bufferRef.current; if (!buffer) return;
    const ctx = getCtx();
    if (playing) {
      const elapsed = (ctx.currentTime - startedAtRef.current) * speedRef.current;
      offsetRef.current = Math.max(0, Math.min(buffer.duration, offsetRef.current + elapsed + secs));
      stopSource(); stopRAF(); setPlaying(false);
      // Restart from new position
      setTimeout(() => toggle(), 0);
    } else {
      offsetRef.current = Math.max(0, Math.min(buffer.duration, offsetRef.current + secs));
      setCurTime(offsetRef.current);
      setProgress(buffer.duration > 0 ? offsetRef.current / buffer.duration : 0);
    }
  };

  const seek = (e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    const buffer = bufferRef.current; if (!buffer) return;
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const clientX = "touches" in e ? (e as React.TouchEvent).touches[0].clientX : (e as React.MouseEvent).clientX;
    const fraction = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    offsetRef.current = fraction * buffer.duration;
    setCurTime(offsetRef.current);
    setProgress(fraction);
    if (playing) { stopSource(); stopRAF(); setPlaying(false); setTimeout(() => toggle(), 0); }
  };

  const cycleSpeed = () => {
    const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
    const next = speeds[(speeds.indexOf(speedRef.current) + 1) % speeds.length];
    const buffer = bufferRef.current;
    if (sourceRef.current && buffer && ctxRef.current) {
      // re-base the position so the seek bar doesn't jump when the speed changes mid-playback
      const ctx = ctxRef.current;
      offsetRef.current = Math.min(offsetRef.current + (ctx.currentTime - startedAtRef.current) * speedRef.current, buffer.duration);
      startedAtRef.current = ctx.currentTime;
      sourceRef.current.playbackRate.value = next;
    }
    speedRef.current = next;
    setSpeed(next);
  };

  const fmt = (s: number) =>
    (!isFinite(s) || isNaN(s)) ? "0:00"
      : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  return (
    <div ref={rootRef} style={{ background: `linear-gradient(135deg,${G1}08,${G2}14)`,
      border: `1.5px solid ${GOLD}55`, borderRadius: 16, padding: "14px 16px" }}>

      {/* Sticky mini-player — a slim bar pinned to the top while the big card is scrolled away */}
      {miniHost && offscreen && createPortal(
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, display: "flex", alignItems: "center", gap: 10,
          padding: "6px 14px", background: `linear-gradient(160deg,${G1},${G2})`, borderBottom: `1px solid ${GOLD}66`,
          boxShadow: "0 3px 12px rgba(0,0,0,.28)", animation: "fadeIn .2s ease" }}>
          <button onClick={toggle} disabled={!loaded && !error} aria-label={playing ? "Pause recording" : "Play recording"}
            style={{ width: 34, height: 34, borderRadius: "50%", border: "none", flexShrink: 0,
              cursor: loaded ? "pointer" : "not-allowed",
              background: loaded ? `linear-gradient(135deg,${GOLD},${GOLD_L})` : "#4B5563",
              display: "flex", alignItems: "center", justifyContent: "center" }}>
            {playing
              ? <span style={{ display: "flex", gap: 3 }}>
                  <span style={{ width: 3.5, height: 13, background: "#1C3A2F", borderRadius: 2 }}/>
                  <span style={{ width: 3.5, height: 13, background: "#1C3A2F", borderRadius: 2 }}/>
                </span>
              : <Play size={15} color={loaded ? "#1C3A2F" : "#9CA3AF"} style={{ marginLeft: 2 }}/>}
          </button>
          <span style={{ fontSize: 11, fontWeight: 700, color: W, minWidth: 32, fontVariantNumeric: "tabular-nums" }}>{fmt(curTime)}</span>
          <div onClick={seek} onTouchStart={seek}
            style={{ flex: 1, height: 26, display: "flex", alignItems: "center", cursor: loaded ? "pointer" : "default" }}>
            <div style={{ width: "100%", height: 5, borderRadius: 3, background: "rgba(255,255,255,.25)", overflow: "hidden" }}>
              <div style={{ height: "100%", borderRadius: 3, background: `linear-gradient(to right,${GOLD},${GOLD_L})`,
                width: `${progress * 100}%`, transition: "width 0.05s linear" }}/>
            </div>
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: "rgba(255,255,255,.65)", minWidth: 32, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{loaded ? fmt(duration) : "--:--"}</span>
          <button onClick={cycleSpeed}
            style={{ padding: "3px 9px", borderRadius: 20, border: `1.5px solid ${GOLD}88`, background: "transparent",
              color: GOLD, fontSize: 11, fontWeight: 800, cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>
            {speed}×
          </button>
        </div>,
        miniHost
      )}

      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <div style={{ width: 40, height: 40, borderRadius: "50%",
          background: `linear-gradient(135deg,${G2},${G3})`,
          display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <Mic size={17} color={GOLD}/>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontWeight: 800, fontSize: 13, color: G1,
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</p>
          <p style={{ margin: 0, fontSize: 10, color: "#9CA3AF" }}>
            {error ? "⚠ Recording unavailable (page was refreshed)" : loaded ? `${fmt(duration)} · ${speed}×` : "Loading audio…"}
          </p>
        </div>
        <button onClick={cycleSpeed}
          style={{ padding: "4px 10px", borderRadius: 20, border: `1.5px solid ${GOLD}88`,
            background: "transparent", color: GOLD, fontSize: 11, fontWeight: 800,
            cursor: "pointer", fontFamily: "inherit", flexShrink: 0 }}>
          {speed}×
        </button>
      </div>

      {/* Controls row: skip-back | play-pause | skip-forward */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 18, marginBottom: 12 }}>
        <button onClick={() => skip(-15)}
          style={{ background: "none", border: "none", cursor: "pointer", padding: 6,
            color: G2, display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
          <SkipBack size={20} color={G2}/>
          <span style={{ fontSize: 8, color: "#9CA3AF", fontWeight: 700 }}>15s</span>
        </button>

        <button onClick={toggle} disabled={!loaded && !error}
          style={{ width: 54, height: 54, borderRadius: "50%", border: "none",
            cursor: loaded ? "pointer" : "not-allowed",
            background: loaded ? `linear-gradient(135deg,${GOLD},${GOLD_L})` : "#E5E7EB",
            display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: loaded ? `0 4px 16px ${GOLD}66` : "none", flexShrink: 0 }}>
          {playing
            ? <span style={{ display: "flex", gap: 4 }}>
                <span style={{ width: 4, height: 16, background: "#1C3A2F", borderRadius: 2 }}/>
                <span style={{ width: 4, height: 16, background: "#1C3A2F", borderRadius: 2 }}/>
              </span>
            : <Play size={20} color={loaded ? "#1C3A2F" : "#9CA3AF"} style={{ marginLeft: 3 }}/>}
        </button>

        <button onClick={() => skip(15)}
          style={{ background: "none", border: "none", cursor: "pointer", padding: 6,
            color: G2, display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
          <SkipForward size={20} color={G2}/>
          <span style={{ fontSize: 8, color: "#9CA3AF", fontWeight: 700 }}>15s</span>
        </button>
      </div>

      {/* Seek bar */}
      <div onClick={seek} onTouchStart={seek}
        style={{ height: 8, borderRadius: 4, background: "#E5E7EB",
          cursor: loaded ? "pointer" : "default", overflow: "hidden", position: "relative", marginBottom: 4 }}>
        <div style={{ height: "100%", borderRadius: 4,
          background: `linear-gradient(to right,${GOLD},${GOLD_L})`,
          width: `${progress * 100}%`, transition: "width 0.05s linear" }}/>
      </div>

      {/* Time stamps */}
      <div style={{ display: "flex", justifyContent: "space-between",
        fontSize: 9, color: "#9CA3AF", fontWeight: 600 }}>
        <span>{fmt(curTime)}</span>
        <span>{loaded ? fmt(duration) : "--:--"}</span>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   PROCTORING INTRO — countdown + instructions before test
═══════════════════════════════════════════════════════════════ */
function ProctoringIntro({onReady,countA,countB}:{onReady:()=>void;countA:number;countB:number}) {
  const [cd,setCd]=useState(10);
  const [ready,setReady]=useState(false);
  useEffect(()=>{if(cd<=0){setReady(true);return;}const t=setTimeout(()=>setCd(x=>x-1),1000);return()=>clearTimeout(t);},[cd]);
  return(
    <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:"24px 20px",gap:16,overflowY:"auto",background:`linear-gradient(160deg,${G0},${G1})`}}>
      <div style={{width:68,height:68,borderRadius:"50%",background:"#7c3aed22",border:"3px solid #7c3aed",display:"flex",alignItems:"center",justifyContent:"center",boxShadow:"0 0 32px #7c3aed44"}}><ShieldCheck size={30} color="#7c3aed"/></div>
      <div style={{textAlign:"center"}}>
        <p style={{margin:"0 0 4px",fontWeight:900,fontSize:20,color:W}}>Proctored Test</p>
        <p style={{margin:0,fontSize:12,color:"rgba(255,255,255,.5)"}}>اختبار الحفظ تحت المراقبة</p>
      </div>
      <div style={{width:"100%",maxWidth:340,background:"rgba(255,255,255,.06)",borderRadius:16,padding:"16px",border:"1px solid rgba(255,255,255,.1)"}}>
        <p style={{margin:"0 0 12px",fontSize:10,fontWeight:800,color:`${GOLD}cc`,textTransform:"uppercase",letterSpacing:.8}}>Before You Begin</p>
        {["🎯 Quiet, focused environment","📵 Do Not Disturb mode on","🚫 Do NOT switch tabs — it will be flagged","📖 Do NOT look at the Qur'an","🤍 Answer honestly — this tests your hifdh"].map((t,i)=>(
          <div key={i} style={{display:"flex",gap:8,padding:"7px 0",borderBottom:i<4?"1px solid rgba(255,255,255,.06)":"none",alignItems:"flex-start"}}>
            <p style={{margin:0,fontSize:12,color:"rgba(255,255,255,.7)",lineHeight:1.5}}>{t}</p>
          </div>
        ))}
      </div>
      <div style={{width:"100%",maxWidth:340,display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
        <div style={{padding:"12px",borderRadius:12,background:`${GOLD}18`,border:`1px solid ${GOLD}44`,textAlign:"center"}}>
          <p style={{margin:0,fontWeight:900,fontSize:22,color:GOLD}}>{countA}</p>
          <p style={{margin:0,fontSize:9,fontWeight:700,color:`${GOLD}88`,textTransform:"uppercase"}}>Section A</p>
          <p style={{margin:0,fontSize:9,color:`${GOLD}66`}}>Today's Pages</p>
        </div>
        <div style={{padding:"12px",borderRadius:12,background:"#7c3aed18",border:"1px solid #7c3aed44",textAlign:"center"}}>
          <p style={{margin:0,fontWeight:900,fontSize:22,color:"#7c3aed"}}>{countB}</p>
          <p style={{margin:0,fontSize:9,fontWeight:700,color:"#7c3aed88",textTransform:"uppercase"}}>Section B</p>
          <p style={{margin:0,fontSize:9,color:"#7c3aed66"}}>Juz Review</p>
        </div>
      </div>
      {!ready?(
        <div style={{padding:"16px 24px",borderRadius:14,background:"rgba(255,255,255,.07)",border:"1px solid rgba(255,255,255,.1)",textAlign:"center",width:"100%",maxWidth:340}}>
          <p style={{margin:"0 0 6px",fontSize:11,color:"rgba(255,255,255,.5)",fontWeight:600}}>Concentrate — test begins in</p>
          <p style={{margin:0,fontWeight:900,fontSize:48,color:GOLD,lineHeight:1}}>{cd}</p>
        </div>
      ):(
        <button onClick={onReady} style={{width:"100%",maxWidth:340,padding:"15px",borderRadius:14,border:"none",cursor:"pointer",fontFamily:"inherit",background:`linear-gradient(135deg,${GOLD},${GOLD_L})`,color:G0,fontWeight:900,fontSize:15,boxShadow:`0 4px 20px ${GOLD}55`}}>
          ✅ I am Focused — Begin Test
        </button>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   PRE-TEST REVIEW — listen to recording + see errors before test
═══════════════════════════════════════════════════════════════ */
function PreTestReview({audioUrl,pageResults,onContinue}:{audioUrl:string|null;pageResults:PageResult[];onContinue:()=>void}) {
  const errorWords=pageResults.flatMap(r=>r.errorWords);
  const avgScore=pageResults.length?Math.round(pageResults.reduce((s,r)=>s+r.score,0)/pageResults.length):0;
  const sc=avgScore>=80?"#16a34a":avgScore>=55?"#d97706":"#dc2626";
  return(
    <div style={{flex:1,overflowY:"auto",padding:"16px 16px 32px",display:"flex",flexDirection:"column",gap:14}}>
      <div style={{borderRadius:18,background:`linear-gradient(135deg,${G1},${G2})`,padding:"16px",border:`1px solid ${GOLD}33`}}>
        <p style={{margin:"0 0 2px",fontSize:10,fontWeight:700,color:`${GOLD}aa`,textTransform:"uppercase",letterSpacing:.6}}>Pre-Test Review</p>
        <p style={{margin:"0 0 4px",fontWeight:900,fontSize:18,color:W}}>Listen Before the Test</p>
        <p style={{margin:0,fontSize:11,color:"rgba(255,255,255,.55)"}}>Review your recitation — note where you need to focus</p>
      </div>
      {audioUrl
        ?<FullAudioPlayer url={audioUrl} label="Your Complete Recitation — Full Playback"/>
        :<div style={{padding:"16px",borderRadius:12,background:`${AMBER}10`,border:`1px solid ${AMBER}33`,textAlign:"center"}}><p style={{margin:0,fontSize:13,color:AMBER,fontWeight:700}}>Audio not available — check connection</p></div>
      }
      <div style={{background:W,borderRadius:14,border:`1px solid ${BRD}`,padding:"14px"}}>
        <p style={{margin:"0 0 10px",fontSize:10,fontWeight:800,color:G3,textTransform:"uppercase",letterSpacing:.5}}>Recitation Summary</p>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <div style={{padding:"12px",borderRadius:12,textAlign:"center",background:`${sc}10`,border:`1.5px solid ${sc}33`}}>
            <p style={{margin:0,fontWeight:900,fontSize:28,color:sc}}>{avgScore}%</p>
            <p style={{margin:0,fontSize:9,fontWeight:700,color:"#6B7280",textTransform:"uppercase"}}>Avg Recitation</p>
          </div>
          <div style={{padding:"12px",borderRadius:12,textAlign:"center",background:"#FEF2F244",border:"1.5px solid #FECACA"}}>
            <p style={{margin:0,fontWeight:900,fontSize:28,color:FAIL}}>{errorWords.length}</p>
            <p style={{margin:0,fontSize:9,fontWeight:700,color:"#6B7280",textTransform:"uppercase"}}>Error Words</p>
          </div>
        </div>
      </div>
      {errorWords.length>0&&(
        <div style={{background:W,borderRadius:14,border:`1px solid ${BRD}`,padding:"14px"}}>
          <p style={{margin:"0 0 10px",fontSize:10,fontWeight:800,color:FAIL,textTransform:"uppercase",letterSpacing:.5}}>⚠️ Focus on These Words During Test</p>
          <div style={{display:"flex",flexWrap:"wrap",gap:6,direction:"rtl"}}>
            {errorWords.slice(0,20).map((w,i)=><span key={i} style={{padding:"4px 10px",borderRadius:8,background:"#FEF2F2",border:"1px solid #FECACA",fontFamily:"'Amiri',serif",fontSize:15,color:FAIL,fontWeight:600}}>{stripWaqf(w)}</span>)}
          </div>
          <p style={{margin:"8px 0 0",fontSize:11,color:AMBER,fontWeight:600}}>📋 Test questions will specifically target these areas</p>
        </div>
      )}
      <button onClick={onContinue} style={{padding:"15px",borderRadius:14,border:"none",cursor:"pointer",background:`linear-gradient(135deg,${GOLD},${GOLD_L})`,color:G0,fontWeight:900,fontSize:15,fontFamily:"inherit",display:"flex",alignItems:"center",justifyContent:"center",gap:8,boxShadow:`0 4px 16px ${GOLD}55`}}>
        <ShieldCheck size={18}/> Proceed to Proctored Test
      </button>
    </div>
  );
}

/* ── Swipeable pager: one Mushaf page per slide. Fills whatever space it is given; swipe only (no buttons/dots) ── */
// Each slide is memoised, and only the pages next to the current one are mounted, so a swipe never has to
// re-render the whole session screen or paint 20 pages at once — that was what made the swipe stutter.
const SwipeSlide = React.memo(function SwipeSlide({ page, height, show, first, onBg, coverUnrevealed, revealProgress, onUnavailable }: {
  page: number; height: number; show: boolean; first: boolean; onBg?: (css: string) => void;
  coverUnrevealed?: boolean; revealProgress?: Record<string, { m: number; n: number; f: number }>; onUnavailable?: () => void;
}) {
  return (
    <div style={{ flex: "0 0 100%", height: "100%", direction: "ltr", scrollSnapAlign: "center", scrollSnapStop: "always",
      display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", contain: "layout paint" }}>
      {show && (
        <div style={{ width: "100%" }}>
          <MushafPageView page={page} seamless pureWhite availableHeight={height} maxStretch={1.4}
            coverUnrevealed={coverUnrevealed} revealProgress={revealProgress} onUnavailable={onUnavailable}
            onBackground={first ? onBg : undefined} />
        </div>
      )}
    </div>
  );
});

function SwipePages({ pages, viewIdx, onView, onBg, coverUnrevealed, revealProgress, onUnavailable }: {
  pages: number[]; viewIdx: number;
  onView: (i: number) => void; onBg?: (css: string) => void;
  /** live recitation: hide the printed page and uncover it word by word following `revealProgress` ("surah:ayah" keys) */
  coverUnrevealed?: boolean; revealProgress?: Record<string, { m: number; n: number; f: number }>; onUnavailable?: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);   // fills the space the screen gives us (measured)
  const ref = useRef<HTMLDivElement>(null);      // the horizontal scroller
  const [h, setH] = useState(0);
  const [cur, setCur] = useState(viewIdx);       // slide in view — local state, so a swipe only re-renders this pager
  const curRef = useRef(viewIdx);
  const notifiedRef = useRef(viewIdx);           // last index reported to the parent
  const timerRef = useRef<number | null>(null);
  const lastW = useRef(0);

  // The page uses ALL the height available between the top bar and the Start button.
  useLayoutEffect(() => {
    const box = boxRef.current; if (!box) return;
    const measure = () => {
      setH(Math.round(box.clientHeight));
      const sc = ref.current;
      if (sc && sc.clientWidth && sc.clientWidth !== lastW.current) {      // width changed (rotate) → stay on the same page
        lastW.current = sc.clientWidth;
        sc.scrollLeft = -curRef.current * sc.clientWidth;
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") { window.addEventListener("resize", measure); return () => window.removeEventListener("resize", measure); }
    const ro = new ResizeObserver(measure); ro.observe(box);
    return () => ro.disconnect();
  }, []);

  // Restore the slide we were on (e.g. coming back from recording)
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) { lastW.current = el.clientWidth; el.scrollLeft = -viewIdx * el.clientWidth; } // RTL scroller: page 1 on the right, scrollLeft goes negative
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The parent moved us (e.g. a restored session) — jump there; ignore echoes of our own reports.
  useEffect(() => {
    if (viewIdx === notifiedRef.current) return;
    notifiedRef.current = viewIdx; curRef.current = viewIdx; setCur(viewIdx);
    const el = ref.current;
    if (el) el.scrollTo({ left: -viewIdx * el.clientWidth, behavior: "auto" });
  }, [viewIdx]);

  useEffect(() => () => { if (timerRef.current) window.clearTimeout(timerRef.current); }, []);

  const onScroll = () => {
    const el = ref.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
    if (i !== curRef.current && i >= 0 && i < pages.length) { curRef.current = i; setCur(i); }
    // Tell the parent only once the swipe has settled, so the big session screen is not re-rendered mid-swipe.
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (notifiedRef.current !== curRef.current) { notifiedRef.current = curRef.current; onView(curRef.current); }
    }, 120);
  };

  return (
    <div ref={boxRef} style={{ position: "absolute", inset: 0 }}>
      <div ref={ref} onScroll={onScroll}
        style={{ position: "absolute", inset: 0, display: "flex", direction: "rtl", overflowX: "auto", overflowY: "hidden",
          scrollSnapType: "x mandatory", overscrollBehaviorX: "contain",
          WebkitOverflowScrolling: "touch", scrollbarWidth: "none" as any, msOverflowStyle: "none" as any }}>
        {pages.map((pn, i) => (
          <SwipeSlide key={pn} page={pn} height={h} show={h > 0 && Math.abs(i - cur) <= 2} first={i === 0}
            onBg={onBg} coverUnrevealed={coverUnrevealed} revealProgress={revealProgress} onUnavailable={onUnavailable} />
        ))}
      </div>
    </div>
  );
}

export type AyahRange = { surah: number; from: number; to: number };
/** A set passage (e.g. a Ramadan day) run through the Daily Hifdh session. Nothing is written to the daily logs. */
export interface SessionProgram {
  key: string; label: string; passMark: number; ranges: AyahRange[]; previous: AyahRange[];
  onComplete: (score: number, mistakes: number) => void;
}
const inRanges = (rs: AyahRange[], a: Ayah) => rs.some(r => a.surah?.number === r.surah && a.numberInSurah >= r.from && a.numberInSurah <= r.to);
async function rangePages(rs: AyahRange[]): Promise<number[]> {
  const set = new Set<number>();
  for (const r of rs) {
    const [a, b] = [await getAyahPage(r.surah, r.from), await getAyahPage(r.surah, r.to)];
    for (let p = a; p <= b; p++) set.add(p);
  }
  return [...set].sort((x, y) => x - y);
}

/** The Daily Hifdh session, limited to the program's verses. */
export function ProgramHifdhSession({ userId, program, onClose }: { userId: string; program: SessionProgram; onClose: () => void }) {
  const [pages, setPages] = useState<number[] | null>(null);
  useEffect(() => { rangePages(program.ranges).then(setPages).catch(() => setPages([])); }, [program.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const assignment = useMemo<Assignment>(() => ({
    id: program.key, student_id: userId, mode: "surah",
    selected_items: program.ranges.map(r => r.surah), daily_pages: pages?.length || 1,
  }), [program.key, userId, pages]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pages?.length) return createPortal(
    <div onClick={onClose} style={{position:"fixed",inset:0,zIndex:9999,background:"#fff",display:"grid",placeItems:"center"}}>
      {pages ? "Could not load the Mushaf page. Tap to go back." : "Loading your portion…"}
    </div>, document.body);
  return createPortal(<SessionOverlay assignment={assignment} userId={userId} todayPages={pages} onClose={onClose} program={program} />, document.body);
}

interface SessionProps {
  program?: SessionProgram;
  assignment: Assignment;
  userId: string;
  todayPages: number[];
  onClose: (completed?: boolean) => void;
  todayLog?: DailyLog | null;
}

function SessionOverlay({ assignment, userId, todayPages, onClose, todayLog, program }: SessionProps) {
  // program sessions keep their own saved progress, apart from the daily revision
  // Keep every self-assigned/teacher-assigned portion's local session and recording state independent.
  const sid = program ? `${program.key}_${userId}` : `${assignment.id}_${userId}`;
  // Admin-configured Hifdh settings (pass mark + "Hifdh Proctoring" on/off).
  // Falls back to the module defaults (55%) until loaded.
  const { settings: hifdhSettings } = useHifdhSettings();
  const PASS_THRESHOLD      = program?.passMark ?? hifdhSettings.pass_mark ?? DEFAULT_HIFDH_SETTINGS.pass_mark;   // admin setting: overall recitation mark
  const TEST_PASS_THRESHOLD = PASS_THRESHOLD;
  const hifdhProctoringEnabled = hifdhSettings.proctoring_enabled;

  // ── Face-capture (webcam) proctoring for the testing phase ──────────────
  // Reuses the same engine that powers HifdhTest.tsx / ExamTaking.tsx. Gated by
  // the admin "Hifdh Proctoring" toggle so it only requests the camera when the
  // school has actually enabled proctored testing.
  const proctoringConfig = React.useMemo(() => ({
    attemptId: `${assignment.id}-${todayISO()}`,
    userId,
    proctoring_enabled: true,
    webcam_required: true,
    screenshot_interval_seconds: 30,
    max_warnings: 5,
    auto_submit_on_violation: false,
    tab_switch_limit: 3,
    sessionType: "hifdh" as const,
    contextLabel: `Hifdh Daily Revision — ${todayISO()}`,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [assignment.id, userId]);

  // If recitation is done today but quiz not yet completed, start directly at quiz
  // Only resume to quiz if recitation is done AND score passed the threshold.
  // A 2% score means they failed recitation — they should redo it, not skip to quiz.
  const recitationAlreadyDone = !!(
    todayLog &&
    !todayLog.completed &&
    todayLog.session_data?.recitation_score != null &&
    todayLog.session_data.recitation_score >= PASS_THRESHOLD
  );

  const [phase,        setPhase]       = useState<Phase>(recitationAlreadyDone ? "proctor_intro" : "intro");
  const procState = useProctoring(
    proctoringConfig,
    phase === "testing" && !!hifdhProctoringEnabled && !!userId,
  );
  const [pageIdx,      setPageIdx]     = useState(0);
  // Daily revision must be recited and graded one page at a time.
  // Each page gets its own Read & Reveal session before advancing.
  const isGroup = false;
  const [viewIdx, setViewIdx] = useState(0);
  const pageGroupsRef = useRef<Ayah[][]>([]);
  const pagesKey = todayPages.join(",");
  const curViewPage = todayPages[isGroup ? viewIdx : pageIdx];
  const [pageAyahs,    setPageAyahs]   = useState<Ayah[]>([]);
  const [fetchingPage, setFetchingPage] = useState(false);
  const [printedBg, setPrintedBg] = useState("#fffdf6");
  const [resultMiniHost, setResultMiniHost] = useState<HTMLElement | null>(null);   // where the result page pins its mini audio bar
  const [winH, setWinH] = useState(typeof window !== "undefined" ? window.innerHeight : 800);
  useEffect(() => {
    const onR = () => setWinH(window.innerHeight);
    window.addEventListener("resize", onR);
    return () => window.removeEventListener("resize", onR);
  }, []);
  // PageResults saved to DB have stripped ayah data (text, numberInSurah, surahName, surahNum).
  // buildQuestions() needs full Ayah objects with surah.number / surah.englishName.
  // Reconstruct them here so .text and .surah.* don't crash when building quiz questions.
  const rebuildPageResults = (raw: any[]): PageResult[] =>
    (raw ?? []).map((r: any) => ({
      ...r,
      ayahs: (r.ayahs ?? []).map((a: any) => ({
        number:        a.number ?? 0,
        numberInSurah: a.numberInSurah ?? 0,
        text:          a.text ?? "",
        surah: {
          number:      a.surahNum ?? 0,
          name:        a.surahName ?? "",
          englishName: a.surahName ?? "",
        },
      })),
      errorWords:      r.errorWords ?? [],
      ayahCorrectness: r.ayahCorrectness ?? [],
      transcript:      r.transcript ?? "",
    }));

  const [pageResults,  setPageResults] = useState<PageResult[]>(
    recitationAlreadyDone
      ? rebuildPageResults(todayLog?.session_data?.page_results ?? [])
      : []
  );
  const [score,        setScore]       = useState<number|null>(null);
  const [errorWords,   setErrorWords]  = useState<string[]>([]);
  const [retryCount,   setRetryCount]  = useState(0);
  const [retryMsg,     setRetryMsg]    = useState("");
  const [questions,    setQuestions]   = useState<Question[]>([]);
  const [juzAyahs,     setJuzAyahs]    = useState<Ayah[]>([]);
  const [tafsirMap,    setTafsirMap]   = useState<Record<string, TafsirEntry>>({});
  const [wordsList,    setWordsList]   = useState<WordMeaning[]>([]);
  const [aiFacts,      setAiFacts]     = useState<AiFact[]>([]);
  const [qIdx,         setQIdx]        = useState(0);
  const [answers,      setAnswers]     = useState<(number|null)[]>([]);
  const qIdxRef = useRef(0); qIdxRef.current = qIdx;
  // Questions are built ONCE for the intro screen (counts + the real test use the same list).
  const previewQs = useMemo(
    () => (phase === "proctor_intro" && questions.length === 0 ? buildQuestions(pageResults, juzAyahs, tafsirMap, wordsList, aiFacts) : []),
    [phase, questions.length, pageResults, juzAyahs, tafsirMap, wordsList, aiFacts],
  );
  // Warm Mushaf glyph data and fonts before each question is opened.
  // Preload the first three during proctor setup, then maintain a three-question look-ahead.
  useEffect(() => {
    if (phase !== "proctor_intro" && phase !== "testing") return;
    const pool = questions.length ? questions : previewQs;
    const start = phase === "testing" ? qIdx : 0;
    pool.slice(start, start + 3).forEach(q => {
      (q.revealPageNumbers ?? []).forEach(page => prefetchGlyphPage(page));
      if (q.type === "listen_record" && q.listenSurahNum && q.listenAyahNum) {
        getAyahPage(q.listenSurahNum, q.listenAyahNum).then(prefetchGlyphPage).catch(() => {});
      }
    });
  }, [phase, questions, previewQs, qIdx]);
  const [recitationScore, setRecitationScore] = useState<number|null>(
    recitationAlreadyDone ? (todayLog?.session_data?.recitation_score ?? null) : null
  );
  const [testScore,    setTestScore]   = useState<number|null>(null);
  const [sectionAScore,setSectionAScore] = useState<number|null>(null);
  const [sectionBScore,setSectionBScore] = useState<number|null>(null);
  const [finalScore,   setFinalScore]  = useState(0);
  const [tabSwitchCount,setTabSwitchCount] = useState(0);
  const [focusWarning, setFocusWarning] = useState(false);
  const [savedAudioUrl,setSavedAudioUrl] = useState<string|null>(
    recitationAlreadyDone ? (todayLog?.session_data?.audio_url ?? null) : null
  );
  // New recordings are stored as an R2 path — turn it into a playable link when revisiting today's log.
  useEffect(() => {
    if (!recitationAlreadyDone || !todayLog?.session_data?.audio_path) return;
    let cancelled = false;
    resolveHifdhSessionAudio(todayLog.session_data).then(u => { if (!cancelled && u) setSavedAudioUrl(prev => prev ?? u); });
    return () => { cancelled = true; };
  }, [recitationAlreadyDone, todayLog?.session_data?.audio_path]);
  // Record-type question state
  const [qRecording,   setQRecording]   = useState(false);
  const [qRecSecs,     setQRecSecs]     = useState(0);
  const [qRecChunks,   setQRecChunks]   = useState<Blob[]>([]);
  const [qRecResult,   setQRecResult]   = useState<{transcript:string;score:number}|null>(null);
  const [qRecDone,     setQRecDone]     = useState(false);
  const qRecTimerRef  = useRef<any>(null);
  const qMediaRecRef  = useRef<MediaRecorder|null>(null);
  const [qChecking,   setQChecking]   = useState(false);      // transcribing / scoring the recorded answer
  const [qRecErr,     setQRecErr]     = useState("");
  const [qRevealOn, setQRevealOn] = useState(false);
  const reciterCtlRef = useRef<ReciterHandle | null>(null);   // replay button on the full-page test screen
  const qRevealOnRef = useRef(false);
  const [qRevealPaused, setQRevealPaused] = useState(false);
  const qRevealPausedRef = useRef(false);
  const [qRevealKey, setQRevealKey] = useState(0);
  const qRevealHandleRef = useRef<RevealHandle | null>(null);
  const pendingAdvanceRef = useRef(false);                    // time ran out while recording → advance after scoring
  const skippedQRef = useRef<Set<number>>(new Set());
  const [listenLoading, setListenLoading] = useState(false);
  // Per-question complexity-based countdown timer (testing phase)
  const [qTimeLeft,    setQTimeLeft]    = useState(0);
  const qCountdownRef  = useRef<any>(null);
  // TTS / listen state
  const [isSpeaking,   setIsSpeaking]   = useState(false);
  const [listenDone,   setListenDone]   = useState(false);
  const [showListenText, setShowListenText] = useState(false);
  const [listenError,    setListenError]    = useState(false);
  const [listenErrorUrl, setListenErrorUrl] = useState("");
  // Ref to the currently-playing CDN audio so we can stop it when question changes
  const listenAudioRef = useRef<HTMLAudioElement | null>(null);
  const [isRecording,  setIsRecording] = useState(false);
  // Pause / resume while reciting. The recorder is paused (not stopped), so the saved audio is one continuous
  // file with the paused time cut out, and the timer stops counting.
  const [isPaused,     setIsPaused]    = useState(false);
  const isPausedRef = useRef(false);
  const t0Ref = useRef(0);               // wall-clock start of the recording timer (shifted forward by every pause)
  const pausedElapsedRef = useRef(0);    // ms recorded when Pause was pressed
  // A recording left unfinished (paused, app closed, refreshed) that the student can continue.
  const [savedRec, setSavedRec] = useState<{ secs: number; page: number | null } | null>(null);
  const resumeInfoRef = useRef<{ secs: number; segs: Blob[]; persisted: number } | null>(null);
  const prevSegsRef   = useRef<Blob[]>([]);          // earlier pieces of the recording in progress
  const recPageRef    = useRef<number | null>(null); // page the recording belongs to (updated every render)
  const flushRecRef   = useRef<(() => Promise<void>) | null>(null);
  const [recSecs,      setRecSecs]     = useState(0);
  // Seconds from a previous partial recording — timer starts here on "Continue Recording"
  const [carryOverSecs, setCarryOverSecs] = useState(0);
  const [submitting,   setSubmitting]  = useState(false);
  const [saveError,    setSaveError]   = useState<string|null>(null);
  const lastSubmitArgs = useRef<[number, number|null, number|null]>([0,null,null]);
  const [audioUrl,     setAudioUrl]    = useState<string|null>(null);
  const [lastTranscript, setLastTranscript] = useState("");
  // Seconds from tapping Stop to the result appearing (shown on the result grid).
  const stopTsRef = useRef<number | null>(null);
  const [checkSecs, setCheckSecs] = useState<number | null>(null);
  const [ayahCorrectness, setAyahCorrectness] = useState<boolean[]>([]);
  // True when transcription returned nothing because no API key is configured
  const [noApiWarning, setNoApiWarning] = useState(false);
  // Pages are recited back-to-back with no per-page result screen. After the last page one combined result
  // (showSummary) lists every page; any page under the pass mark can be re-recited from there (redoIdx).
  const [showSummary, setShowSummary] = useState(false);
  const [redoIdx, setRedoIdx] = useState<number | null>(null);
  // Picked once per session — picking at every render made the complete screen jump around.
  const [hadith] = useState(() => HADITHS[Math.floor(Math.random()*HADITHS.length)]);
  const [finalDur, setFinalDur] = useState<number|null>(null);
  const completeDurRef = useRef<number|null>(null);
  const sessionStart = useRef(Date.now());
  const timerRef     = useRef<any>(null);
  const mediaRecRef  = useRef<MediaRecorder|null>(null);
  const audioChunks  = useRef<Blob[]>([]);
  const audioBlobRef       = useRef<Blob|null>(null);
  const audioStorageUrlRef = useRef<string|null>(null);
  const attemptRef    = useRef(0);
  const [audioReadyTick, setAudioReadyTick] = useState(0);
  const pageAyahsRef = useRef<Ayah[]>([]);
  // Pages where only part belongs to the assigned surah (e.g. Adh-Dhariyat starts half-way down):
  // the rest is blurred on screen and left out of the reference text used for scoring.
  const clipFor = (pn: number): number[] | null => assignment ? pageClipForAssignment(assignment as any, pn) : null;
  // Cache page requests per assignment so the following page can be fetched while the student
  // is still reciting the current one. The transition then reuses the already-resolved page data.
  const clippedPageCacheRef = useRef<Map<number, Promise<Ayah[]>>>(new Map());
  const fetchClipped = (pn: number): Promise<Ayah[]> => {
    const cached = clippedPageCacheRef.current.get(pn);
    if (cached) return cached;
    const request = fetchPageAyahs(pn).then(a => {
      if (program) return a.filter(x => inRanges(program.ranges, x)).map(x => ({ ...x, pageNumber: pn }));
      const c = clipFor(pn);
      const verseRanges = assignment ? allowedVerseRangesForPage(parseSegments(assignment.notes), pn) : null;
      const kept = c ? a.filter(x => c.includes(x.surah?.number))
        : verseRanges ? a.filter(x => verseRanges.some(r => x.surah?.number === r.surah && x.numberInSurah >= r.from && x.numberInSurah <= r.to))
        : a;
      return (kept.length ? kept : a).map(x => ({ ...x, pageNumber: pn }));
    }).catch(error => {
      clippedPageCacheRef.current.delete(pn);
      throw error;
    });
    clippedPageCacheRef.current.set(pn, request);
    return request;
  };
  const recSecsRef   = useRef(0);
  const wakeLockRef  = useRef<any>(null);

  // Read & Reveal needs no model: the browser's own speech recognition does the listening, nothing is downloaded.
  // Tafseer text for today's pages (used for the tafseer questions).
  useEffect(() => {
    if (phase !== "pre_test_review" && phase !== "proctor_intro") return;
    let cancelled = false;
    (async () => {
      const earlierPages = program ? (program.previous.length ? await rangePages(program.previous) : []) : assignment ? earlierPagesForTafsir(assignment, todayPages, 5) : [];
      const [todayMap, earlierParts] = await Promise.all([
        fetchTafsirForPages(todayPages),
        fetchTafsirForPages(earlierPages),
      ]);
      if (cancelled) return;
      const earlierMap: Record<string, TafsirEntry> = {};
      for (const part of earlierParts) {
        for (const [key, value] of Object.entries(part)) earlierMap[key] = { ...value, prev: true };
      }
      const combined = { ...earlierMap, ...todayMap };
      if (Object.keys(combined).length) setTafsirMap(combined);
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Ibn Kathir (online) → knowledge questions for today's pages. Starts as soon as the recitation is accepted.
  useEffect(() => {
    if (phase !== "pre_test_review" && phase !== "proctor_intro") return;
    if (aiFacts.length) return;
    let cancelled = false;
    (async () => {
      const ayahText: Record<string, string> = {};
      for (const r of pageResults) for (const a of (r.ayahs ?? []) as Ayah[]) if (a?.text) ayahText[`${a.surah.number}:${a.numberInSurah}`] = stripWaqf(a.text);
      if (!Object.keys(ayahText).length) return;
      try {
        const facts = await generateIbnKathirFacts(todayPages, ayahText);
        if (!cancelled && facts.length) setAiFacts(facts);
      } catch (e) { console.warn("[HifdhDaily] Ibn Kathir questions unavailable:", e); }
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Word-by-word meanings for the "meaning of the word" questions (today's pages + a few earlier ones).
  useEffect(() => {
    if (phase !== "pre_test_review" && phase !== "proctor_intro") return;
    let cancelled = false;
    (async () => {
      const earlierPages = assignment && !program ? earlierPagesForTafsir(assignment, todayPages, 5) : [];
      const [todayWords, earlierWords] = await Promise.all([
        fetchWordsForPages(todayPages),
        fetchWordsForPages(earlierPages),
      ]);
      if (!cancelled) setWordsList([
        ...todayWords,
        ...earlierWords.map(w => ({ ...w, prev: true })),
      ]);
    })();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ── WAKE LOCK: keep screen on for entire session ─────────────────────────
  useEffect(() => {
    const acquire = async () => {
      try {
        if ("wakeLock" in navigator) {
          wakeLockRef.current = await (navigator as any).wakeLock.request("screen");
        }
      } catch { /* browser doesn't support or user denied */ }
    };
    acquire();
    const onVisible = () => { if (document.visibilityState === "visible") acquire(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      wakeLockRef.current?.release().catch(() => {});
    };
  }, []);

  // (session persistence lives further down, after the recording/analysis functions it uses)

  // ── RETURN BANNER state ───────────────────────────────────────────────────
  const [returnBanner, setReturnBanner] = useState<"recitation"|"test"|null>(null);

  // ── VISIBILITY CHANGE during session: stop recording, show resume banner ─
  useEffect(() => {
    const handleReturn = () => {
      if (document.visibilityState !== "visible") return;
      // Coming back to the tab must NEVER end the recording (a notification, a call or a quick app
      // switch used to cut long recitations short). The timer is wall-clock based, so it is already right.
      if (isRecording) return;
      if (phase === "testing") setReturnBanner("test");
    };
    document.addEventListener("visibilitychange", handleReturn);
    return () => document.removeEventListener("visibilitychange", handleReturn);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isRecording]);

  /* ── fetch ayahs when phase=reading ── */
  const ayahsForPageRef = useRef<number | null>(null);   // the page the loaded pageAyahs belong to
  useEffect(() => {
    if (phase!=="reading") return;
    if (isGroup) {
      // Load every page of the day; the reference text for scoring is all pages joined in order.
      let cancelled = false;
      setFetchingPage(true); setPageAyahs([]);
      Promise.all(todayPages.map(fetchClipped)).then(groups => {
        if (cancelled) return;
        pageGroupsRef.current = groups;
        const flat = groups.flat();
        setPageAyahs(flat); pageAyahsRef.current = flat; setFetchingPage(false);
      });
      return () => { cancelled = true; };
    }
    const pn = todayPages[pageIdx];
    if (!pn) return;
    ayahsForPageRef.current = null;
    setFetchingPage(true); setPageAyahs([]);
    fetchClipped(pn).then(a => { ayahsForPageRef.current = pn; setPageAyahs(a); pageAyahsRef.current = a; setFetchingPage(false); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, pageIdx, pagesKey]);

  // Fetch the next page in the background as soon as the current page is available.
  // This keeps network latency out of the page-to-page transition after the student finishes.
  useEffect(() => {
    if (phase !== "reading" || isGroup || !pageAyahs.length) return;
    const nextPage = todayPages[pageIdx + 1];
    if (nextPage) void fetchClipped(nextPage).catch(error => {
      console.warn("[HifdhDaily] next page preload failed; it will retry on transition:", error);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, pageIdx, pageAyahs.length, pagesKey]);

  /* ── Split the single combined result back into one PageResult per page ── */
  const buildGroupResults = (tx: string, corr: boolean[], sc: number): PageResult[] => {
    const groups = pageGroupsRef.current;
    const all = alignAyahs(tx, groups.flat());   // ONE grading of the whole recording, sliced per page
    let off = 0;
    let wAt = 0;
    const heardAll = revealHeardRef.current ?? undefined;
    const totalWords = all.perAyah.reduce((n, a) => n + a.words.length, 0);
    return todayPages.map((pn, i) => {
      const ay = groups[i] ?? [];
      const c = corr.slice(off, off + ay.length);
      const pageWords = all.perAyah.slice(off, off + ay.length).flatMap(a => a.words);
      off += ay.length;
      const heard_words = heardAll && heardAll.length === totalWords ? heardAll.slice(wAt, wAt + pageWords.length) : undefined;
      wAt += pageWords.length;
      return { pageNum: pn, score: sc, errorWords: getErrorWords(tx, ay), ayahs: ay,
               ayahCorrectness: c, transcript: i === 0 ? tx : "",
               grades: encodeGrades(pageWords), extras: i === 0 ? all.extras : [], grouped_recording: true, heard_words };
    });
  };

  /* ── keep recSecsRef in sync so mr.onstop can read it ── */
  useEffect(() => { recSecsRef.current = recSecs; }, [recSecs]);

  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  /* ── save partial log whenever a page evaluation lands ── */
  /* This lets the admin see the attempt even if the student never passes */
  useEffect(() => {
    // Saved as soon as the recording lands (score still null → "analysing"), not only when a score exists, so
    // staff see the attempt and hear the recording even if the student leaves or the analysis never finishes.
    if (phase !== "page_result" || program) return;
    const analysing = score === null;
    const today = todayISO();
    const last  = lastResultRef.current;
    // Build word-level results using compareWords (same as مراجعة)
    const ref       = pageAyahsRef.current.map((a:any)=>a.text).join(" ");
    const analysisAll = alignAyahs(last?.tx ?? "", pageAyahsRef.current);   // same grading as the result screen
    const wordRes   = analysisAll.words;
    const snapAyahs = (list: any[]) => (list ?? []).map((a: any) => ({
      text: a.text, numberInSurah: a.numberInSurah, surahName: a.surah?.englishName ?? a.surahName, surahNum: a.surah?.number ?? a.surahNum,
    }));
    // miss log for staff: red / yellow words with what the model heard instead (fire-and-forget)
    if (!analysing) void logRecitationMisses({
      studentId: userId, logDate: today, pageNum: todayPages[isGroup ? 0 : pageIdx] ?? null,
      words: wordRes, transcript: last?.tx ?? "",
    });
    // one save at a time, in order — an "analysing" save must never land after the scored one
    saveChainRef.current = saveChainRef.current.then(async () => {
      try {
        // Preserve teacher override: if teacher already reviewed this log, keep their score and override flag
        const existingTeacherOverride = todayLog?.session_data?.teacher_override;
        const { error } = await (supabase as any).from("hifdh_daily_logs").upsert({
          student_id:    userId,
          assignment_id: assignment?.id,
          log_date:      today,
          pages_revised: todayPages.length,
          avg_score:     existingTeacherOverride ? existingTeacherOverride.score : (score ?? 0),
          duration_secs: recSecsRef.current,
          completed:     false,          // always save — even on failed/retry attempts
          session_data: {
            recitation_score: score,
            test_score:       null,
            ...(analysing ? { analysing: true } : {}),
            // R2 AND the fallback both failed → staff are told instead of silently seeing nothing
            ...(!audioStorageUrlRef.current && audioBlobRef.current ? { audio_pending_upload: true } : {}),
            pages_done:       isGroup ? todayPages : todayPages.slice(0, pageIdx + 1),
            // audioStorageUrlRef is guaranteed populated before setScore fires (see mr.onstop fix)
            audio_url:        null,
            audio_path:       audioStorageUrlRef.current,
            page_results: analysing ? [] : isGroup
              // One recording for all pages: full transcript + word detail on the first
              // entry, per-page ayah correctness / errors split out for each page.
              ? buildGroupResults(last?.tx ?? "", last?.ayahCorrectness ?? [], score).map((r, i) => ({
                  pageNum: r.pageNum, score, transcript: r.transcript,
                  word_results: i === 0 ? wordRes.map(w => ({ word: w.word, status: w.status })) : [],
                  ayahs: snapAyahs(r.ayahs),
                  grades: r.grades, extras: r.extras,
                  ayahCorrectness: r.ayahCorrectness, errorWords: r.errorWords,
                  grouped_recording: true,
                  ...(r.heard_words ? { heard_words: r.heard_words } : {}),
                }))
              : [
              ...pageResults,
              {
                pageNum:         todayPages[pageIdx],
                score,
                transcript:      last?.tx ?? "",
                word_results:    wordRes.map(w => ({ word: w.word, status: w.status })),
                ayahs:           snapAyahs(pageAyahsRef.current),
                grades:          encodeGrades(wordRes),   // green / yellow / red, read back by the admin + teacher screens
                ...(revealHeardRef.current && revealHeardRef.current.length === wordRes.length ? { heard_words: revealHeardRef.current } : {}),
                extras:          analysisAll.extras,
                ayahCorrectness: last?.ayahCorrectness ?? [],
                errorWords,
              },
            ],
            // Flag for admin/teacher dashboards only — never shown to the student.
            // Lets staff see at a glance that this page's score is unreliable
            // because no transcription engine returned text (e.g. API outage).
            recitation_engine: revealOnRef.current ? "read_reveal" : "legacy",
            ...(revealNoAudioRef.current ? { audio_unavailable: true, audio_unavailable_reason: RECORD_AUDIO ? "microphone_not_shared_with_speech_recognition" : "recording_switched_off" } : {}),
            ...(revealSilentRef.current ? { audio_silent: true } : {}),
            ...(noApiWarning ? { transcription_failed: true, transcription_failed_reason: lastTranscribeErrorRef.current || "unknown" } : {}),
            // Preserve teacher override so it isn't wiped by re-attempts
            ...(existingTeacherOverride ? { teacher_override: existingTeacherOverride } : {}),
          },
        }, { onConflict: "student_id,assignment_id,log_date" });
        if (error) console.warn("[HifdhDaily] interim save error:", error);
      } catch(e) { console.warn("[HifdhDaily] interim save exception:", e); }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, score, audioReadyTick]);


  /* ── Proctoring: detect tab switches during test ─────────────── */
  useEffect(()=>{
    if(phase!=="testing") return;
    const handler=()=>{
      if(document.hidden){
        setTabSwitchCount(c=>c+1);
        setFocusWarning(true);
        setTimeout(()=>setFocusWarning(false), 4000);
      }
    };
    document.addEventListener("visibilitychange",handler);
    return()=>document.removeEventListener("visibilitychange",handler);
  },[phase]);

  /* ── Hifdh Proctoring (admin-controlled, default OFF) ───────────────────
     When enabled in Admin Settings → Hifdh → Hifdh Proctoring, this extends
     focus-mode protection across the ENTIRE session — recitation ("reading"/
     recording) AND the questions/test ("testing") phase — not just the quiz:
       • Detects tab/app switching (flags it, same counter used by teachers)
       • Blocks copy, cut, paste and right-click so students can't look up
         answers or paste in text
     This is intentionally separate from the camera-based useProctoring hook
     (used elsewhere for exams) — Hifdh sessions are voice-based and don't
     need a webcam, just focus protection. */
  useEffect(() => {
    if (!hifdhProctoringEnabled) return;
    if (phase !== "reading" && phase !== "testing") return;
    const onHidden = () => {
      if (document.hidden) {
        setTabSwitchCount(c => c + 1);
        setFocusWarning(true);
        setTimeout(() => setFocusWarning(false), 4000);
      }
    };
    const block = (e: Event) => e.preventDefault();
    document.addEventListener("visibilitychange", onHidden);
    document.addEventListener("copy", block);
    document.addEventListener("cut", block);
    document.addEventListener("paste", block);
    document.addEventListener("contextmenu", block);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      document.removeEventListener("copy", block);
      document.removeEventListener("cut", block);
      document.removeEventListener("paste", block);
      document.removeEventListener("contextmenu", block);
    };
  }, [hifdhProctoringEnabled, phase]);

  /* ── Fetch juz ayahs for Section B (lazy, from assignment start up to today) ──
     Bounded below by `base` (the admin-assigned starting point — e.g. Juz 1 page 1)
     and above by `todayFirst` (never reaches into pages not yet revised).
     Capped to the most recent MAX_LOOKBACK pages for performance on long programmes,
     while still allowing review of any page within that window, not just the last 3. */
  const fetchJuzAyahs = useCallback(async () => {
    if (juzAyahs.length > 0) return juzAyahs;
    if (program) {
      // "previous revision" = the verses of the earlier days
      if (!program.previous.length) return [];
      const got = await Promise.all((await rangePages(program.previous)).map(fetchPageAyahs));
      const prev = got.flat().filter(a => inRanges(program.previous, a));
      setJuzAyahs(prev);
      return prev;
    }
const MAX_LOOKBACK = 20;
    const pageList = assignmentPageList(assignment);
    const todayFirst = todayPages[0] ?? 1;
    const pagesToFetch: number[] = [];
    if (pageList) {
      // Mixed assignment: previous pages are the ones before today's first page IN THE LIST
      // (Mushaf order), not simply page-1, page-2 ...
      const at = pageList.indexOf(todayFirst);
      const before = at > 0 ? pageList.slice(Math.max(0, at - MAX_LOOKBACK), at) : [];
      pagesToFetch.push(...before);
    } else {
      const base = (() => {
        const a = assignment;
        const first = a.selected_items?.[0];
        if (!first) return 1;
        if (a.mode === "juz") return JUZ_START_PAGES[first] ?? 1;
        return 1;
      })();
      for (let p = Math.max(base, todayFirst - MAX_LOOKBACK); p < todayFirst; p++) {
        if (p >= 1 && p <= 604) pagesToFetch.push(p);
      }
    }
    if (!pagesToFetch.length) return [];
    const results = await Promise.all(pagesToFetch.map(fetchClipped));
    const flat = results.flat();
    setJuzAyahs(flat);
    return flat;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignment, todayPages, juzAyahs]);

  /* ── Read & Reveal (replaces the recitation step) ──────────────────────────────────────────────────────── */
  const [revealOn, setRevealOn] = useState(false);              // this recitation is graded live by Read & Reveal
  const [revealAudioOn, setRevealAudioOn] = useState(true);     // …and the recorder is still running next to it
  const revealOnRef = useRef(false);
  const revealHandleRef = useRef<RevealHandle | null>(null);
  const revealGradeRef = useRef<RevealFinish | null>(null);     // grading handed over at Finish; finalizeTranscript turns it into the page's key-transcript
  const revealNoAudioRef = useRef(false);                       // the phone would not share the microphone → graded without a recording
  const revealSilentRef = useRef(false);                        // the recorder only got silence (staff are told)
  const revealHeardRef = useRef<string[] | null>(null);         // what was heard for each page word (saved for the staff review)
  const micLevelRef = useRef(0);
  const meterRef = useRef<{ ctx: AudioContext; id: ReturnType<typeof setInterval> } | null>(null);
  const stopMeter = () => {
    const m = meterRef.current; meterRef.current = null; micLevelRef.current = 0;
    if (m) { clearInterval(m.id); try { void m.ctx.close(); } catch { /* noop */ } }
  };
  const startMeter = (stream: MediaStream) => {
    stopMeter();
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new AC();
      try { void ctx.resume(); } catch { /* noop */ }
      const an = ctx.createAnalyser(); an.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      const id = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        micLevelRef.current = micLevelRef.current * 0.5 + Math.sqrt(sum / buf.length) * 0.5;
      }, 200);
      meterRef.current = { ctx, id };
    } catch { /* no meter → the "recorder is silent" check simply stays quiet */ }
  };
  useEffect(() => () => stopMeter(), []);   // eslint-disable-line react-hooks/exhaustive-deps

  const micRef = useRef<MediaStream | null>(null);
  useEffect(() => () => { try { micRef.current?.getTracks().forEach(t => t.stop()); } catch { /* noop */ } }, []);   // leaving the page releases the mic
  const startRecording = useCallback(async (resume: boolean = false) => {
    try {
      isPausedRef.current = false; setIsPaused(false);
      // Continuing a saved recording: its earlier audio becomes finished pieces and this run adds a new one.
      if (!readRevealSupported()) {                      // Read & Reveal is the only way to recite: it needs the browser's speech recognition
        alert("This browser can't listen to your recitation. Please open the app in Chrome on your phone and try again.");
        return;
      }
      const revealMode = true;
      revealOnRef.current = true; setRevealOn(true); setRevealAudioOn(RECORD_AUDIO);
      revealNoAudioRef.current = !RECORD_AUDIO; revealSilentRef.current = false; revealGradeRef.current = null; revealHeardRef.current = null;
      // storage clean-up runs while the microphone is being opened (it used to be awaited twice, one after the other, before anything showed)
      const clearP = clearSavedRecording(sid, todayISO()).catch(() => undefined); resume = false;   // a reveal grading cannot be continued from a half recording
      const info = resume ? resumeInfoRef.current : null;
      const carry = info ? info.secs : 0;
      if (info) {
        prevSegsRef.current = info.segs.slice();
        for (let i = info.persisted; i < info.segs.length; i++) await idbSaveBlob(recSegKey(sid, todayISO(), i), info.segs[i]);
        await idbDeleteBlob(`${sid}_${todayISO()}_partial`);
        resumeInfoRef.current = null; setSavedRec(null);
      } else {
        prevSegsRef.current = []; resumeInfoRef.current = null; setSavedRec(null);
      }
      setAudioUrl(null); setSavedAudioUrl(null); audioChunks.current = []; audioBlobRef.current = null; audioStorageUrlRef.current = null;
      if (RECORD_AUDIO) {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          // Raw microphone — no browser processing at all (no echo cancel, noise suppression or auto-gain/compression)
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          sampleRate: 48000,
          channelCount: 1,
        }
      });
      micRef.current = stream;
      const mime = ["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg"].find(t => {
        try { return MediaRecorder.isTypeSupported(t); } catch { return false; }
      }) || "";
      const mr = new MediaRecorder(stream, mime ? {
        mimeType: mime,
        audioBitsPerSecond: 128000,   // 128 kbps — transparent for speech, and a 5-page recitation stays small
      } : { audioBitsPerSecond: 128000 });
      const blobKey = `${sid}_${todayISO()}_partial`;
      let lastPartialSave = 0;
      const writeMeta = () => {
        try {
          const secs = isPausedRef.current ? Math.floor(pausedElapsedRef.current / 1000) : Math.floor((Date.now() - t0Ref.current) / 1000);
          localStorage.setItem(recMetaKey(sid, todayISO()), JSON.stringify({
            secs, segs: prevSegsRef.current.length, paused: isPausedRef.current, page: recPageRef.current, savedAt: Date.now(),
          }));
        } catch { /* storage full — the recording is still on screen */ }
      };
      const savePartial = (): Promise<void> => {
        lastPartialSave = Date.now();
        writeMeta();
        return idbSaveBlob(blobKey, new Blob(audioChunks.current, { type: mime || "audio/webm" }));
      };
      flushRecRef.current = savePartial;
      mr.ondataavailable = (e) => {
        if (e.data?.size > 0) {
          audioChunks.current.push(e.data);
          // Persist the accumulated recording to IndexedDB so a page refresh doesn't lose it — but only
          // every 15 s. (It used to be rewritten 5× a second, which grows quadratically and froze or
          // crashed long recordings.)
          if (Date.now() - lastPartialSave > 15000) savePartial();
        }
      };
      const flushPartial = () => { if (mr.state !== "inactive") savePartial(); };
      window.addEventListener("pagehide", flushPartial);
      document.addEventListener("visibilitychange", flushPartial);
      mr.onstop = () => {
        window.removeEventListener("pagehide", flushPartial);
        document.removeEventListener("visibilitychange", flushPartial);
        stream.getTracks().forEach(t => t.stop());
        micRef.current = null; stopMeter();
        clearInterval(timerRef.current);

        // Audio routing is handled inside FullAudioPlayer/AudioPlayerWidget via AudioContext.decodeAudioData().
        const curBlob = new Blob(audioChunks.current, { type: mime || "audio/webm" });
        const prevSegs = prevSegsRef.current;
        const proceed = (blob: Blob) => {
        prevSegsRef.current = []; resumeInfoRef.current = null;
        audioBlobRef.current = blob;
        // survives a refresh (result page rebuilds from it); only then is the saved-for-later copy dropped
        idbSaveBlob(`${sid}_${todayISO()}_final`, blob).then(() => clearSavedRecording(sid, todayISO()));
        const localUrl = URL.createObjectURL(blob);
        setAudioUrl(localUrl);
        setSavedAudioUrl(localUrl);
        const capturedSecs = recSecsRef.current;
        const ayahs = pageAyahsRef.current;
        setPhase("page_result");
        setScore(null);
        setNoApiWarning(false);   // a new recording must not inherit the "couldn't score" banner from an earlier failed one

        // Upload audio to storage — defined inline so it can close over blob/userId/today.
        // Returns a signed URL (time-limited, auth-independent) so admin playback works
        // even on private buckets. The local blob URL is kept for immediate student playback
        // and is NEVER replaced with the storage URL (avoids 403 on private buckets).
        // Straight to R2 (6 tries, then the Supabase fallback bucket) so staff always get the recording —
        // whatever the score. If nothing works the recording stays on the device and is retried (see below).
        const uploadAudioToStorage = (): Promise<string|null> => saveHifdhRecording(userId, todayISO(), blob);

        // Run transcription AND storage upload in parallel.
        // setScore must only fire AFTER both resolve — otherwise the interim-save
        // useEffect fires while audioStorageUrlRef is still null (the race condition).
        // Upload runs in the BACKGROUND — the score no longer waits on it (a slow/retrying R2
        // upload used to hold the "Analysing…" screen). When it lands, the interim save re-runs
        // (audioReadyTick) so the log gets its audio_path.
        const myAttempt = attemptRef.current;
        uploadAudioToStorage().then((storageUrl) => {
          if (attemptRef.current !== myAttempt) return;
          audioStorageUrlRef.current = storageUrl;
          setAudioReadyTick(t => t + 1);
        });
        finalizeTranscript(blob).then((tx) => {
          // ── DO NOT call setSavedAudioUrl(storageUrl) here ────────────────────────────────────────
          // savedAudioUrl is already set to the local blob URL (line above Promise.all).
          // Replacing it with the remote URL caused silent playback failure:
          //   • getPublicUrl returns a URL even for private buckets → 403 when fetched
          //   • FullAudioPlayer fires an error event → player stuck on "⚠ Tap ▶ to retry"
          // The local blob URL is valid for the lifetime of this page session and always
          // plays immediately. The signed storage URL is only needed for admin/DB saving.

          // If no transcription API is configured, show a soft-fail:
          // score 0 but with a clear message rather than silent 0%.
          if (tx === "__NO_API__") {
            setLastTranscript("");
            lastResultRef.current = { tx: "", ayahCorrectness: [] };
            setScore(0);
            setErrorWords([]);
            setAyahCorrectness([]);
            setNoApiWarning(true); // show "Transcription unavailable" banner
            console.warn("[HifdhDaily] Transcription failed — reason:", lastTranscribeErrorRef.current);
            idbDeleteBlob(`${sid}_${todayISO()}_partial`);
            setCarryOverSecs(0);
            return;
          }

          const sc   = alignAyahs(tx, ayahs).score;   // same alignment as the grid + red words + ayah colours
          const errs = getErrorWords(tx, ayahs);
          const corr = getAyahCorrectness(tx, ayahs, capturedSecs);
          setLastTranscript(tx);
          setCheckSecs(transcribeMsRef.current != null ? transcribeMsRef.current / 1000
            : stopTsRef.current != null ? (performance.now() - stopTsRef.current) / 1000 : null);
          stopTsRef.current = null;
          lastResultRef.current = { tx, ayahCorrectness: corr };
          setScore(sc); setErrorWords(errs); setAyahCorrectness(corr);
          // Partial blob no longer needed — clean up IDB and reset carry-over
          idbDeleteBlob(`${sid}_${todayISO()}_partial`);
          setCarryOverSecs(0);
        });
        };   // end proceed
        if (!prevSegs.length) proceed(curBlob);
        else {
          // the recitation was recorded in several pieces (paused / reopened) → join them into one file first
          setPhase("page_result"); setScore(null);
          mergeAudioSegments([...prevSegs, curBlob]).then(proceed, (e) => { console.warn("[HifdhDaily] joining pieces failed:", e); proceed(curBlob); });
        }
      };
      attemptRef.current++;
      // The recorder only keeps the audio for staff; the recitation itself is graded live by Read & Reveal.
      mr.start(1000);
      mediaRecRef.current = mr;
      // If the phone takes the microphone away (a call, another app) keep everything recited so far and
      // go to the result instead of leaving a dead recording running.
      try { stream.getAudioTracks().forEach(t => { t.onended = () => { if (mediaRecRef.current === mr) { if (revealOnRef.current) finishReveal(); else handleStop(); } }; }); } catch { /* noop */ }
      startMeter(stream);   // Read & Reveal listens by itself; here we only watch the recorder's loudness
      }
      await clearP;
      setIsRecording(true);
      setRecSecs(carry);                   // resume from previous session's elapsed time
      recSecsRef.current = carry;
      // Wall-clock timer: browsers slow setInterval down while the tab is in the background.
      t0Ref.current = Date.now() - carry * 1000;
      clearInterval(timerRef.current);
      timerRef.current = setInterval(() => {
        setRecSecs(Math.floor((Date.now() - t0Ref.current) / 1000));
      }, 500);

    } catch {
      alert("Mic access denied. Please allow microphone access and try again.");
    }
  }, []);

  const lastTranscribeErrorRef = useRef<string>("");
  const transcribeMsRef = useRef<number | null>(null);

  const finalizeTranscript = async (_fullBlob: Blob): Promise<string> => {
    // Read & Reveal already graded every word while the student recited: hand that grading to the page as its key-"transcript"
    // (the same mechanism the old grading used), so score, grid, red words, ayah colours and saving work unchanged.
    const rg = revealGradeRef.current;
    if (rg) { revealGradeRef.current = null; return registerCtcGrading(rg.heardText, rg.words); }
    lastTranscribeErrorRef.current = "no_reveal_grading";
    return "__NO_API__";
  };

  const lastResultRef = useRef<{ tx: string; ayahCorrectness: boolean[] } | null>(null);

  // ══ REFRESH-PROOF SESSION ═══════════════════════════════════════════════════
  // Every screen of today's session (recite → result → pre-test review → test → results → complete)
  // is saved as it changes and put back exactly on reload. Small data → localStorage; the recording
  // → IndexedDB. A result that was still being analysed when the page reloaded is re-analysed from the
  // saved recording, and an upload that had not finished is retried.
  recPageRef.current = todayPages[isGroup ? 0 : pageIdx] ?? null;
  const SESSION_PREFIX = program ? `hifdh_program_${program.key}_` : `hifdh_session_v2_${assignment.id}_`;
  const SESSION_KEY = `${SESSION_PREFIX}${userId}_${todayISO()}`;
  const FINAL_BLOB_KEY = `${sid}_${todayISO()}_final`;
  const [hydrated, setHydrated] = useState(false);

  const softFailTranscript = () => {
    setLastTranscript("");
    lastResultRef.current = { tx: "", ayahCorrectness: [] };
    setScore(0); setErrorWords([]); setAyahCorrectness([]);
    setNoApiWarning(true);
  };

  // Upload the saved recording again (the first upload had not finished before the reload).
  const reuploadAudio = async (blob: Blob) => {
    const path = await saveHifdhRecording(userId, todayISO(), blob);
    if (path) { audioStorageUrlRef.current = path; setAudioReadyTick(t => t + 1); }
  };

  // Upload still missing (offline / flaky network)? Keep trying while the result screen is open and as
  // soon as the phone is back online — the recording is safe in IndexedDB meanwhile.
  useEffect(() => {
    if (phase !== "page_result" || score === null || audioStorageUrlRef.current) return;
    let stopped = false, busy = false, tries = 0;
    const attempt = async () => {
      if (stopped || busy || audioStorageUrlRef.current || tries >= 12) return;
      const blob = audioBlobRef.current; if (!blob) return;
      busy = true; tries++;
      try { await reuploadAudio(blob); } finally { busy = false; }
    };
    const iv = setInterval(attempt, 30000);
    window.addEventListener("online", attempt);
    attempt();
    return () => { stopped = true; clearInterval(iv); window.removeEventListener("online", attempt); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, score, audioReadyTick]);

  // ── SAVE on every change ─────────────────────────────────────────────────
  useEffect(() => {
    if (!hydrated || !userId) return;
    if (phase === "intro") { try { localStorage.removeItem(SESSION_KEY); } catch { /* noop */ } return; }
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        v: 2, savedAt: Date.now(),
        phase, pageIdx, viewIdx, pageResults, recitationScore, retryCount, showSummary,
        recSecs: recSecsRef.current,
        score, errorWords, lastTranscript, ayahCorrectness, checkSecs, noApiWarning,
        pageAyahs: pageAyahs.length ? pageAyahs : undefined,
        pageGroups: isGroup && pageGroupsRef.current.length ? pageGroupsRef.current : undefined,
        lastResult: lastResultRef.current ?? undefined,
        audioPath: audioStorageUrlRef.current,
        questions: questions.length ? questions : undefined,
        answers: questions.length ? answers : undefined,
        qIdx, juzAyahs: juzAyahs.length ? juzAyahs : undefined,
        testScore, sectionAScore, sectionBScore, finalScore,
      }));
    } catch { /* storage full / private mode — non-critical */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, phase, pageIdx, viewIdx, pageResults, recitationScore, retryCount, showSummary, score, errorWords,
      lastTranscript, ayahCorrectness, checkSecs, noApiWarning, pageAyahs, questions, answers, qIdx,
      juzAyahs, testScore, sectionAScore, sectionBScore, finalScore, audioReadyTick]);

  // The saved recording is only needed until the day is complete.
  useEffect(() => { if (phase === "complete") idbDeleteBlob(FINAL_BLOB_KEY); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── RESTORE on mount ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!userId) { setHydrated(true); return; }
    try {
      // leftovers from other days
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith(SESSION_PREFIX) && k !== SESSION_KEY) localStorage.removeItem(k);
      }
      const raw = localStorage.getItem(SESSION_KEY);
      const d = raw ? JSON.parse(raw) : null;
      if (d && d.v === 2 && d.phase && d.phase !== "intro") {
        // The "complete" screen is only brought back after a quick reload, not on a later visit.
        const nav = (performance.getEntriesByType?.("navigation")?.[0] as any)?.type;
        if (d.phase === "complete" && !(nav === "reload" && Date.now() - d.savedAt < 30 * 60 * 1000)) {
          localStorage.removeItem(SESSION_KEY);
        } else {
          setPageIdx(d.pageIdx ?? 0);
          setViewIdx(d.viewIdx ?? 0);
          if (d.pageResults) setPageResults(d.pageResults);
          if (d.recitationScore != null) setRecitationScore(d.recitationScore);
          setRetryCount(d.retryCount ?? 0);
          setShowSummary(!!d.showSummary);
          recSecsRef.current = d.recSecs ?? 0;
          if (Array.isArray(d.pageAyahs)) { setPageAyahs(d.pageAyahs); pageAyahsRef.current = d.pageAyahs; }
          if (Array.isArray(d.pageGroups)) pageGroupsRef.current = d.pageGroups;
          if (d.lastResult) lastResultRef.current = d.lastResult;
          audioStorageUrlRef.current = d.audioPath ?? null;
          setScore(d.score ?? null); setErrorWords(d.errorWords ?? []);
          setLastTranscript(d.lastTranscript ?? ""); setAyahCorrectness(d.ayahCorrectness ?? []);
          setCheckSecs(d.checkSecs ?? null); setNoApiWarning(!!d.noApiWarning);
          if (Array.isArray(d.questions)) { setQuestions(d.questions); setAnswers(d.answers ?? new Array(d.questions.length).fill(null)); }
          setQIdx(d.qIdx ?? 0);
          if (Array.isArray(d.juzAyahs)) setJuzAyahs(d.juzAyahs);
          setTestScore(d.testScore ?? null);
          setSectionAScore(d.sectionAScore ?? null); setSectionBScore(d.sectionBScore ?? null);
          setFinalScore(d.finalScore ?? 0);

          if (d.phase === "reading") {
            if (d.recSecs) setCarryOverSecs(d.recSecs);   // resume timer
            idbLoadBlob(`${sid}_${todayISO()}_partial`).then(blob => { if (blob) audioChunks.current = [blob]; });
            setPhase("reading");
          } else if (d.phase === "testing") {
            // Proctored test: the camera/permission screen must be passed again, but nothing answered is lost.
            setPhase("proctor_intro"); setReturnBanner("test");
          } else {
            const wasAnalysing = d.phase === "page_result" && d.score == null && !d.showSummary;
            setPhase(d.phase);
            idbLoadBlob(FINAL_BLOB_KEY).then(blob => {
              if (wasAnalysing) { setPhase("reading"); return; }   // the live grading cannot be rebuilt from the audio → recite again
              if (!blob) return;
              audioBlobRef.current = blob;
              const url = URL.createObjectURL(blob);
              setAudioUrl(url); setSavedAudioUrl(url);
              if (d.phase === "page_result") {
                if (!d.audioPath) reuploadAudio(blob);
              }
            });
          }
        }
      }
    } catch { try { localStorage.removeItem(SESSION_KEY); } catch { /* noop */ } }
    setHydrated(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // Look for a recording left unfinished on this device today (paused, app closed or refreshed).
  const loadSavedRec = async () => {
    if (!userId) return;
    try {
      const day = todayISO();
      const m = JSON.parse(localStorage.getItem(recMetaKey(sid, day)) || "null");
      if (!m || !(Number(m.secs) >= 0)) return;
      const segs: Blob[] = [];
      for (let i = 0; i < (Number(m.segs) || 0); i++) { const b = await idbLoadBlob(recSegKey(sid, day, i)); if (b) segs.push(b); }
      const part = await idbLoadBlob(`${userId}_${day}_partial`);
      if (part) segs.push(part);
      if (!segs.length) { clearSavedRecording(sid, day); return; }
      resumeInfoRef.current = { secs: Number(m.secs) || 0, segs, persisted: Number(m.segs) || 0 };
      setSavedRec({ secs: Number(m.secs) || 0, page: m.page ?? null });
    } catch { /* nothing to continue */ }
  };
  useEffect(() => { loadSavedRec(); }, [userId]);   // eslint-disable-line react-hooks/exhaustive-deps

  const pauseRecording = () => {
    const mr = mediaRecRef.current;
    if (!mr || mr.state !== "recording") return;
    try { mr.requestData(); } catch { /* noop */ }      // flush what has been recorded so far
    try { mr.pause(); } catch { return; }               // browser can't pause → leave the recording running
    isPausedRef.current = true; setIsPaused(true);
    clearInterval(timerRef.current);
    pausedElapsedRef.current = Date.now() - t0Ref.current;
    setRecSecs(Math.floor(pausedElapsedRef.current / 1000));
    // keep it on the device so closing / refreshing while paused loses nothing
    setTimeout(() => { try { void flushRecRef.current?.(); } catch { /* noop */ } }, 350);
  };

  // Back while paused: keep the recording for later instead of scoring half of it.
  const leaveWhilePaused = async () => {
    const mr = mediaRecRef.current;
    try { await flushRecRef.current?.(); } catch { /* noop */ }
    if (mr) { mr.onstop = null as any; try { if (mr.state !== "inactive") mr.stop(); } catch { /* noop */ } }
    mediaRecRef.current = null;
    try { micRef.current?.getTracks().forEach(t => t.stop()); } catch { /* noop */ }
    micRef.current = null;
    clearInterval(timerRef.current);
    isPausedRef.current = false; setIsPaused(false); setIsRecording(false);
    await loadSavedRec();
    setPhase("intro");
  };

  const discardSavedRec = () => {
    if (!window.confirm("Delete your saved recording and start again from the beginning?")) return;
    clearSavedRecording(sid, todayISO());
    resumeInfoRef.current = null; prevSegsRef.current = []; setSavedRec(null);
  };

  const resumeRecording = () => {
    const mr = mediaRecRef.current;
    if (!mr || mr.state !== "paused") return;
    try { mr.resume(); } catch { return; }
    isPausedRef.current = false; setIsPaused(false);
    t0Ref.current = Date.now() - pausedElapsedRef.current;   // paused time does not count
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setRecSecs(Math.floor((Date.now() - t0Ref.current) / 1000));
    }, 500);
    try { void flushRecRef.current?.(); } catch { /* noop */ }   // meta says "recording" again
  };

  const handleStop = () => {
    stopTsRef.current = performance.now();
    isPausedRef.current = false; setIsPaused(false);
    setIsRecording(false);
    clearInterval(timerRef.current);
    if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
      mediaRecRef.current.stop(); // triggers mr.onstop → finalizeTranscript → setScore
    }
    mediaRecRef.current = null;
    // mr.onstop handles setPhase("page_result") + setScore(null) + fill
  };

  /* ── Read & Reveal: finish / pause / resume / leave / microphone problems ───────────────────────────────── */
  // No recording to wait for (the phone would not share the microphone): show the result straight away.
  const noAudioFinish = (g: RevealFinish) => {
    stopTsRef.current = null;
    isPausedRef.current = false; setIsPaused(false); setIsRecording(false);
    clearInterval(timerRef.current); stopMeter();
    const tx = registerCtcGrading(g.heardText, g.words);
    const ayahs = pageAyahsRef.current;
    const capturedSecs = recSecsRef.current;
    audioBlobRef.current = null; audioStorageUrlRef.current = null; setAudioUrl(null); setSavedAudioUrl(null);
    setNoApiWarning(false);
    setPhase("page_result"); setScore(null);
    const sc = alignAyahs(tx, ayahs).score;
    const errs = getErrorWords(tx, ayahs);
    const corr = getAyahCorrectness(tx, ayahs, capturedSecs);
    setLastTranscript(tx); setCheckSecs(null);
    lastResultRef.current = { tx, ayahCorrectness: corr };
    setScore(sc); setErrorWords(errs); setAyahCorrectness(corr);
    idbDeleteBlob(`${sid}_${todayISO()}_partial`);
    setCarryOverSecs(0);
  };
  const finishReveal = () => {
    const g = revealHandleRef.current?.finish();
    if (!g) return;                                   // nothing recited yet — the reader says so
    revealGradeRef.current = g;
    revealHeardRef.current = g.heard;
    const mr = mediaRecRef.current;
    if (mr && mr.state !== "inactive" && !revealNoAudioRef.current) handleStop();   // mr.onstop → finalizeTranscript hands over the grading
    else noAudioFinish(g);
  };
  const revealPause = () => {
    const mr = mediaRecRef.current;
    if (mr && mr.state === "recording") { pauseRecording(); return; }
    if (isPausedRef.current) return;
    isPausedRef.current = true; setIsPaused(true);           // no recorder to pause (audio switched off) — just stop the clock
    clearInterval(timerRef.current);
    pausedElapsedRef.current = Date.now() - t0Ref.current;
    setRecSecs(Math.floor(pausedElapsedRef.current / 1000));
  };
  const revealResume = () => {
    const mr = mediaRecRef.current;
    if (mr && mr.state === "paused") { resumeRecording(); return; }
    if (!isPausedRef.current) return;
    isPausedRef.current = false; setIsPaused(false);
    t0Ref.current = Date.now() - pausedElapsedRef.current;
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => { setRecSecs(Math.floor((Date.now() - t0Ref.current) / 1000)); }, 500);
  };
  // Speech recognition and the recorder cannot share the microphone on this phone: keep the recitation (it is what is graded),
  // release the recorder, and tell staff there is no audio for this attempt.
  const revealMicConflict = () => {
    revealNoAudioRef.current = true; setRevealAudioOn(false);
    const mr = mediaRecRef.current;
    if (mr) { mr.onstop = null as any; try { if (mr.state !== "inactive") mr.stop(); } catch { /* noop */ } }
    mediaRecRef.current = null;
    try { micRef.current?.getTracks().forEach(t => t.stop()); } catch { /* noop */ }
    micRef.current = null; stopMeter();
    audioChunks.current = [];
    idbDeleteBlob(`${sid}_${todayISO()}_partial`);
  };
  const revealAudioSilent = () => { revealSilentRef.current = true; };
  // Back during a Read & Reveal recitation: its progress cannot be saved for later, so ask and then drop everything.
  const leaveReveal = () => {
    if (!window.confirm("Leave this recitation? Your progress on this page will be lost.")) return;
    try { revealHandleRef.current?.finish(); } catch { /* noop */ }
    const mr = mediaRecRef.current;
    if (mr) { mr.onstop = null as any; try { if (mr.state !== "inactive") mr.stop(); } catch { /* noop */ } }
    mediaRecRef.current = null;
    try { micRef.current?.getTracks().forEach(t => t.stop()); } catch { /* noop */ }
    micRef.current = null; stopMeter();
    clearInterval(timerRef.current);
    revealGradeRef.current = null; audioChunks.current = [];
    isPausedRef.current = false; setIsPaused(false); setIsRecording(false);
    clearSavedRecording(sid, todayISO());
    idbDeleteBlob(`${sid}_${todayISO()}_partial`);
    setPhase("intro");
  };

  // Retry icon during a Read & Reveal recitation: drop this attempt (recording + grading) and start the same page again from word 1.
  const [revealKey, setRevealKey] = useState(0);
  const retryReveal = () => {
    if (!window.confirm("Start this page again from the beginning? What you have recited so far will be discarded.")) return;
    try { revealHandleRef.current?.finish(); } catch { /* noop */ }
    const mr = mediaRecRef.current;
    if (mr) { mr.onstop = null as any; try { if (mr.state !== "inactive") mr.stop(); } catch { /* noop */ } }
    mediaRecRef.current = null;
    try { micRef.current?.getTracks().forEach(t => t.stop()); } catch { /* noop */ }
    micRef.current = null; stopMeter();
    clearInterval(timerRef.current);
    revealGradeRef.current = null; revealHeardRef.current = null; audioChunks.current = [];
    isPausedRef.current = false; setIsPaused(false); setIsRecording(false);
    idbDeleteBlob(`${sid}_${todayISO()}_partial`);
    setRecSecs(0); recSecsRef.current = 0; setCarryOverSecs(0);
    setRevealKey(k => k + 1);
    void startRecording();                                   // clears the saved recording and begins a fresh one
  };

  // Reset per-question record state when question changes
  useEffect(() => {
    // Stop any CDN audio or TTS that was playing for the previous question
    stopListenAudio();
    setQRecording(false); setQRecSecs(0); setQRecChunks([]); setQRecResult(null); setQRecDone(false);
    qRevealOnRef.current = false; setQRevealOn(false); qRevealHandleRef.current = null;
    qRevealPausedRef.current = false; setQRevealPaused(false);
    setListenDone(false); setShowListenText(false);
    setListenError(false);
    setListenErrorUrl("");
    clearInterval(qRecTimerRef.current);
    setQChecking(false); setQRecErr(""); setListenLoading(false);
    pendingAdvanceRef.current = false;
    const oldMr = qMediaRecRef.current;
    if (oldMr && oldMr.state !== "inactive") {
      try { oldMr.onstop = null; oldMr.stop(); oldMr.stream.getTracks().forEach(t => t.stop()); } catch {}
    }
    qMediaRecRef.current = null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qIdx]);

  const startQRecording = async () => {
    const idx = qIdx;
    const q = questions[idx];
    if (!q || qMediaRecRef.current || qChecking) return;
    setQRecChunks([]); setQRecResult(null); setQRecDone(false); setQRecSecs(0); setQRecErr("");
    stopListenAudio();
    // The answer is listened to by the browser's own speech recognition (no model, no audio kept).
    const listener = startListening();
    if (!listener) { setQRecErr("This browser can't listen to your answer. Open the app in Chrome on your phone, or skip this question."); return; }
    // A tiny stand-in with the recorder's shape, so the countdown, question change and time-up code keep working unchanged.
    const mr: any = {
      state: "recording",
      stream: { getTracks: () => [] as MediaStreamTrack[] },
      onstop: null as null | (() => void),
      stop() {
        if (mr.state === "inactive") return;
        mr.state = "inactive";
        if (mr.onstop) void mr.onstop(); else listener.cancel();
      },
    };
    mr.onstop = async () => {
      clearInterval(qRecTimerRef.current);
      if (qMediaRecRef.current === mr) qMediaRecRef.current = null;
      const stillHere = () => qIdxRef.current === idx;
      if (stillHere()) { setQRecording(false); setQChecking(true); }

      const advanceIfTimeUp = (fallbackAnswer: number | null) => {
        if (!pendingAdvanceRef.current) return;
        pendingAdvanceRef.current = false;
        if (fallbackAnswer !== null) setAnswers(prev => { if (prev[idx] !== null && prev[idx] !== undefined) return prev; const a = [...prev]; a[idx] = fallbackAnswer; return a; });
        setTimeout(() => { if (qIdxRef.current === idx) nextQRef.current(); }, 80);
      };
      const fail = (msg: string) => {
        if (stillHere()) { setQChecking(false); setQRecErr(msg); }
        advanceIfTimeUp(1);
      };

      const heard = await listener.stop();
      const raw = heard.text.trim();
      if (!raw) {
        fail(heard.error === "not-allowed" || heard.error === "service-not-allowed"
          ? "Microphone permission was denied. Allow the microphone in the browser settings and try again."
          : heard.error === "network"
          ? "Speech recognition needs an internet connection. Tap record to try again, or skip."
          : "We couldn't hear your voice. Hold the phone closer, recite right after you tap record, and try again.");
        return;
      }
      const expWords = normalizeArabic(q.correctText || "").split(/\s+/).filter(Boolean);
      const gotWords = normalizeArabic(raw).split(/\s+/).filter(Boolean);
      let matched = 0;
      const used2 = new Set<number>();
      for (const ew of expWords) {
        for (let i = 0; i < gotWords.length; i++) {
          if (used2.has(i)) continue;
          if (wordsMatch(ew, gotWords[i])) { matched++; used2.add(i); break; }
        }
      }
      const sc = expWords.length > 0 ? Math.round((matched / expWords.length) * 100) : 70;
      if (!skippedQRef.current.has(idx)) {
        // Auto-mark answer: score >= 60 = correct (0 = pass sentinel). Functional update → never clobbers other answers.
        setAnswers(prev => { const a = [...prev]; a[idx] = sc >= 60 ? 0 : 1; return a; });
      }
      if (stillHere()) { setQRecResult({ transcript: "", score: sc }); setQRecDone(true); setQChecking(false); }
      advanceIfTimeUp(null);
    };
    qMediaRecRef.current = mr;
    setQRecording(true);
    qRecTimerRef.current = setInterval(() => setQRecSecs(s => s+1), 1000);
  };

  const startQReveal = () => {
    const idx = qIdxRef.current;
    const q = questions[idx];
    if (!q?.revealAyahs?.length || qRevealOnRef.current || qChecking) return;
    stopListenAudio();
    setQRecErr(""); setQRecResult(null); setQRecDone(false); setQRecSecs(0);
    qRevealOnRef.current = true; setQRevealOn(true); setQRecording(true);
    qRevealPausedRef.current = false; setQRevealPaused(false);
    clearInterval(qRecTimerRef.current);
    qRecTimerRef.current = setInterval(() => setQRecSecs(s => s + 1), 1000);
  };

  const pauseQReveal = () => {
    if (!qRevealOnRef.current || qRevealPausedRef.current) return;
    qRevealPausedRef.current = true; setQRevealPaused(true);
    clearInterval(qRecTimerRef.current);
  };

  const resumeQReveal = () => {
    if (!qRevealOnRef.current || !qRevealPausedRef.current) return;
    qRevealPausedRef.current = false; setQRevealPaused(false);
    clearInterval(qRecTimerRef.current);
    qRecTimerRef.current = setInterval(() => setQRecSecs(s => s + 1), 1000);
  };

  const finishQReveal = () => {
    const idx = qIdxRef.current;
    const g: RevealFinish | null = qRevealHandleRef.current?.finish() ?? null;
    if (!g) {
      if (pendingAdvanceRef.current) {
        pendingAdvanceRef.current = false;
        setAnswers(prev => { const a = [...prev]; a[idx] = 1; return a; });
        qRevealOnRef.current = false; setQRevealOn(false); setQRecording(false);
        clearInterval(qRecTimerRef.current);
        setTimeout(() => { if (qIdxRef.current === idx) nextQRef.current(); }, 80);
      }
      return;
    }
    clearInterval(qRecTimerRef.current);
    const credits = g.words.reduce((sum, w) => sum + (typeof w.credit === "number" ? w.credit : w.grade === "ok" ? 1 : w.grade === "close" ? 0.5 : 0), 0);
    const sc = g.words.length ? Math.round((credits / g.words.length) * 100) : 0;
    if (!skippedQRef.current.has(idx)) {
      setAnswers(prev => { const a = [...prev]; a[idx] = sc >= 60 ? 0 : 1; return a; });
    }
    qRevealOnRef.current = false; setQRevealOn(false); setQRecording(false);
    qRevealPausedRef.current = false; setQRevealPaused(false);
    setQRecResult({ transcript: "", score: sc }); setQRecDone(true); setQChecking(false);
    // No result card and no "Next Question" tap: as soon as the passage is recited the next question opens.
    pendingAdvanceRef.current = false;
    setTimeout(() => { if (qIdxRef.current === idx) nextQRef.current(); }, 80);
  };

  const retryQReveal = () => {
    if (!qRevealOnRef.current) return;
    qRevealHandleRef.current?.finish();
    qRevealHandleRef.current = null;
    setQRecSecs(0);
    qRevealPausedRef.current = false; setQRevealPaused(false);
    clearInterval(qRecTimerRef.current);
    qRecTimerRef.current = setInterval(() => setQRecSecs(s => s + 1), 1000);
    setQRevealKey(k => k + 1);
  };

  const stopQRecording = () => {
    clearInterval(qRecTimerRef.current);
    const mr = qMediaRecRef.current;
    if (mr && mr.state !== "inactive") { try { mr.stop(); } catch { /* noop */ } }
  };

  // ── playListenAudio ────────────────────────────────────────────────────────
  // Listen questions must ALWAYS play the actual Mishary Alafasy Qur'an
  // recitation from the CDN — never a generic Web Speech TTS voice, which
  // mispronounces Arabic and has none of the correct tajweed. If the CDN
  // genuinely fails, we surface a retry state rather than substituting TTS.
  // ──────────────────────────────────────────────────────────────────────────
  const listenCtxRef   = useRef<AudioContext | null>(null);
  const listenSrcRef   = useRef<AudioBufferSourceNode | null>(null);
  const listenTokenRef = useRef(0);
  const stopListenAudio = () => {
    listenTokenRef.current++;
    if (listenSrcRef.current) {
      try { listenSrcRef.current.onended = null; listenSrcRef.current.stop(); } catch {}
      try { listenSrcRef.current.disconnect(); } catch {}
      listenSrcRef.current = null;
    }
    if (listenAudioRef.current) {
      listenAudioRef.current.pause(); listenAudioRef.current.src = "";
      listenAudioRef.current = null;
    }
    setIsSpeaking(false); setListenLoading(false);
  };

  // The verse audio is downloaded + decoded in the background as soon as the test is known (both mirrors at
  // once, first one wins), so the tap — or the automatic start — plays with no wait.
  const listenBufCache = useRef(new Map<string, Promise<AudioBuffer | null>>());
  const listenUrlsFor = (surahNum: number, ayahNum: number, globalNum?: number): string[] => {
    const every = quranAyahAudioUrl(surahNum, ayahNum, "Alafasy_128kbps");
    const isl = globalNum && globalNum > 0 ? `https://cdn.islamic.network/quran/audio/128/ar.alafasy/${globalNum}.mp3` : null;
    return [isl, every].filter(Boolean) as string[];
  };
  const loadListenBuffer = (surahNum: number, ayahNum: number, globalNum?: number): Promise<AudioBuffer | null> => {
    const key = `${surahNum}:${ayahNum}`;
    const hit = listenBufCache.current.get(key);
    if (hit) return hit;
    const urls = listenUrlsFor(surahNum, ayahNum, globalNum);
    const p = new Promise<AudioBuffer | null>(resolve => {
      let left = urls.length;
      if (!left) { resolve(null); return; }
      urls.forEach(async url => {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 15000);
          const r = await fetch(url, { signal: ctrl.signal });
          clearTimeout(t);
          if (!r.ok) throw new Error("HTTP " + r.status);
          resolve(await decodeForPlayback(await r.arrayBuffer()));
        } catch (e: any) {
          console.warn("[HifdhDaily] listen audio fetch failed:", url, e?.message ?? e);
          if (--left === 0) resolve(null);
        }
      });
    });
    listenBufCache.current.set(key, p);
    p.then(b => { if (!b) listenBufCache.current.delete(key); });
    return p;
  };

  const playListenAudio = async (_text: string, surahNum?: number, numberInSurah?: number, globalNum?: number, auto = false) => {
    stopListenAudio();
    setListenError(false);
    setListenErrorUrl("");
    if (!(surahNum && surahNum > 0 && numberInSurah && numberInSurah > 0)) {
      console.error("[HifdhDaily] listen_choose missing surah/ayah —",
        "surahNum:", surahNum, "numberInSurah:", numberInSurah, "globalNum:", globalNum);
      setListenError(true);
      setListenErrorUrl("missing verse data (surahNum=" + (surahNum??0) + " ayah=" + (numberInSurah??0) + ")");
      return;
    }
    const token = ++listenTokenRef.current;
    setListenLoading(true);
    // A fresh context on the loudspeaker route (after the mic was used, Android otherwise plays silently or via
    // the earpiece). Started right here, inside the tap / answer transition.
    const ctxP = freshPlaybackContext(listenCtxRef.current).catch(() => null);
    const bufP = loadListenBuffer(surahNum, numberInSurah, globalNum);
    const [ctx, buf] = await Promise.all([ctxP, bufP]);
    listenCtxRef.current = ctx;                         // kept even if superseded, so the next call closes it
    if (token !== listenTokenRef.current) return;       // student moved on / tapped again
    setListenLoading(false);
    // Automatic start only when the browser lets sound play; otherwise wait quietly for the tap.
    if (auto && (!ctx || ctx.state !== "running" || !buf)) return;

    if (ctx && buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.onended = () => {
        if (listenSrcRef.current === src) {
          listenSrcRef.current = null; setIsSpeaking(false); setListenDone(true);   // ← the question clock starts now
        }
      };
      listenSrcRef.current = src;
      setIsSpeaking(true);
      src.start(0);
      return;
    }
    // Fallback: plain <audio> element, trying each mirror in turn.
    const urls = listenUrlsFor(surahNum, numberInSurah, globalNum);
    setIsSpeaking(true);
    const viaHtmlAudio = (i: number) => {
      if (token !== listenTokenRef.current) return;
      if (i >= urls.length) { setIsSpeaking(false); setListenError(true); setListenErrorUrl(urls[0] ?? ""); return; }
      const audio = new Audio(urls[i]);
      listenAudioRef.current = audio;
      audio.onended = () => { setIsSpeaking(false); setListenDone(true); listenAudioRef.current = null; };
      audio.onerror = () => { listenAudioRef.current = null; viaHtmlAudio(i + 1); };
      audio.play().catch(() => { listenAudioRef.current = null; viaHtmlAudio(i + 1); });
    };
    viaHtmlAudio(0);
  };

  // Warm the cache while the student is still on the intro screen / earlier questions.
  useEffect(() => {
    if (phase !== "proctor_intro" && phase !== "testing") return;
    (questions.length ? questions : previewQs).forEach(q => {
      if (isListenType(q) && q.listenSurahNum && q.listenAyahNum) {
        void loadListenBuffer(q.listenSurahNum, q.listenAyahNum, q.listenGlobalNum);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, questions, previewQs]);

  // Start the verse by itself when a listen question opens (runs after the per-question reset effect).
  useEffect(() => {
    if (phase !== "testing" || testScore !== null) return;
    const q = questions[qIdx];
    if (!q || !isListenType(q) || q.type === "listen_record") return;
    void playListenAudio(q.listenText || q.prompt, q.listenSurahNum, q.listenAyahNum, q.listenGlobalNum, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qIdx, phase, questions.length]);

  const acceptPage = () => {
    const last = lastResultRef.current || { tx: "", ayahCorrectness: [] };
    if (isGroup) {
      // Single combined recording passed → record every page as passed together, go to the test.
      const results = buildGroupResults(last.tx, last.ayahCorrectness, score!);
      setPageResults(results); setRetryCount(0);
      setRecitationScore(score!); setScore(null);
      fetchJuzAyahs().then(()=>{ setPhase("pre_test_review"); });
      return;
    }
    const an = alignAyahs(last.tx, pageAyahs);
    const r: PageResult={
      pageNum:todayPages[pageIdx], score:score!, errorWords, ayahs:pageAyahs,
      ayahCorrectness: last.ayahCorrectness,
      transcript: last.tx,
      grades: encodeGrades(an.words), extras: an.extras,
      heard_words: revealHeardRef.current && revealHeardRef.current.length === an.words.length ? revealHeardRef.current : undefined,
    };
    // Re-reciting a page from the summary replaces its earlier result; otherwise the result is appended.
    const newResults = redoIdx != null
      ? pageResults.map((pr, i) => (i === redoIdx ? r : pr))
      : [...pageResults, r];
    setPageResults(newResults); setRetryCount(0); setScore(null);
    const avgRec = Math.round(newResults.reduce((a,pr)=>a+pr.score,0)/newResults.length);
    if (redoIdx != null) {
      setRedoIdx(null); setRecitationScore(avgRec); setShowSummary(true); setPhase("page_result");
      return;
    }
    const next=pageIdx+1;
    if(next<todayPages.length){ autoNextPageRef.current = true; setPageIdx(next); setViewIdx(next); setPhase("reading"); }
    else {
      // last page done → ONE combined result for the whole day (no result screen in between pages)
      setRecitationScore(avgRec); setShowSummary(true);
    }
  };

  // A finished page opens the next one and recitation carries straight on (no Start Reciting tap in between).
  const autoNextPageRef = useRef(false);
  useEffect(() => {
    if (phase !== "reading") { if (phase !== "page_result") autoNextPageRef.current = false; return; }
    if (!autoNextPageRef.current || isRecording || fetchingPage || !pageAyahs.length) return;
    if (ayahsForPageRef.current !== todayPages[pageIdx]) return;   // still holding the previous page's verses
    autoNextPageRef.current = false;
    void startRecording();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isRecording, fetchingPage, pageAyahs, pageIdx]);

  // Proceed from the combined result to the pre-test review (only once every page has passed).
  const proceedToTest = () => {
    setShowSummary(false);
    fetchJuzAyahs().then(()=>{ setPhase("pre_test_review"); });
  };

  // Re-recite one page that was under the pass mark.
  const redoPage = (i: number) => {
    setRedoIdx(i); setShowSummary(false); setPageIdx(i); setViewIdx(i);
    setScore(null); setRetryCount(c=>c+1); setRecSecs(0); setPhase("reading");
  };

  // As soon as a page has been scored it is stored and the next page opens straight away (the combined result
  // is shown after the last page). A recitation that could not be scored (noApiWarning) still stops on the
  // result screen so the student can record that page again.
  const acceptPageRef = useRef(acceptPage);
  acceptPageRef.current = acceptPage;
  useEffect(() => {
    if (phase !== "page_result" || showSummary || score == null || noApiWarning) return;
    const tx = lastResultRef.current?.tx ?? "";
    const mistakes = alignAyahs(tx, pageAyahsRef.current).words.filter(w => w.grade === "wrong" || w.grade === "missed").length;
    if (mistakes > MAX_PAGE_MISTAKES) { retryTooManyMistakes(mistakes); return; }
    acceptPageRef.current();
  }, [phase, score, noApiWarning, showSummary, pageIdx, pagesKey]);

  // A page with more than MAX_PAGE_MISTAKES wrong/missed words is recited again before moving on.
  const retryTooManyMistakes = (n: number) => {
    setRetryMsg(`This page had ${n} mistakes (the limit is ${MAX_PAGE_MISTAKES}). Look over it once more, then recite it again.`);
    setScore(null); setRetryCount(c=>c+1); setRecSecs(0); setPhase("reading");
  };

  const retryPage = () => {
    setRetryMsg(RETRY_MSGS[retryCount%RETRY_MSGS.length]);
    setScore(null); setRetryCount(c=>c+1); setRecSecs(0); setPhase("reading");
  };

  const pickAnswer=(i:number)=>{ const a=[...answers]; a[qIdx]=i; setAnswers(a); };
  const nextQ=()=>{
    // For record questions, ensure at least attempted
    const q = questions[qIdx];
    if (isRecType(q)) {
      // Not recorded → counts as not passed (never overwrites an answer that is already set)
      setAnswers(prev=>{ if(prev[qIdx]!==null&&prev[qIdx]!==undefined) return prev; const a=[...prev]; a[qIdx]=1; return a; });
    }
    if(qIdx<questions.length-1) setQIdx(i=>i+1); else gradeTest();
  };

  // ── Per-question countdown timer ─────────────────────────────────────────
  // Resets whenever the active question changes; time budget scales with the
  // question's complexity (see questionTimeLimit). On expiry the question is
  // auto-submitted: in-progress recordings are stopped (their transcript is
  // still scored), unanswered MCQs are left blank (scored as incorrect), and
  // the test advances to the next question automatically.
  const nextQRef = useRef(nextQ);
  useEffect(() => { nextQRef.current = nextQ; });

  // The clock for a LISTEN question only starts once the verse has finished playing once (or the audio
  // failed, so the student is never stuck). It also pauses while a recorded answer is being checked.
  const curQ = questions[qIdx];
  const listenGateOpen = !curQ || !(isListenType(curQ) || hasReciterCue(curQ)) || listenDone || listenError;
  const timerRunning = phase === "testing" && testScore === null && !!curQ && listenGateOpen && !qChecking && !qRevealPaused;
  const qLeftRef = useRef(0);

  // 1) new question → reset the clock to that question's limit (not yet ticking)
  useEffect(() => {
    if (phase !== "testing" || testScore !== null || !questions[qIdx]) { qLeftRef.current = 0; setQTimeLeft(0); return; }
    const limit = questionTimeLimit(questions[qIdx]);
    qLeftRef.current = limit; setQTimeLeft(limit);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qIdx, phase, questions.length]);

  // 2) tick only while allowed; pausing keeps the remaining seconds
  useEffect(() => {
    clearInterval(qCountdownRef.current);
    if (!timerRunning || qLeftRef.current <= 0) return;
    qCountdownRef.current = setInterval(() => {
      qLeftRef.current = Math.max(0, qLeftRef.current - 1);
      setQTimeLeft(qLeftRef.current);
      if (qLeftRef.current <= 0) {
        clearInterval(qCountdownRef.current);
        // Time's up. A recording in progress is stopped and scored first, THEN the test moves on.
        const mr = qMediaRecRef.current;
        if (mr && mr.state !== "inactive") { pendingAdvanceRef.current = true; try { mr.stop(); } catch { /* noop */ } }
        else if (qRevealOnRef.current) { pendingAdvanceRef.current = true; finishQReveal(); }
        else nextQRef.current();
      }
    }, 1000);
    return () => clearInterval(qCountdownRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerRunning, qIdx]);

  const gradeTest=()=>{
    const sA = questions.filter(q=>q.section==="A");
    const sB = questions.filter(q=>q.section==="B");
    const calcSc=(qs:Question[])=>{
      if(!qs.length) return null;
      let pts=0; let total=0;
      qs.forEach(q=>{
        const ai=questions.indexOf(q);
        const a=answers[ai];
        const isRec=isRecType(q);
        if(isRec){
          // record answer: 0=pass(correct), 1=fail
          pts+=(a===0?1:0); total+=1;
        } else {
          pts+=(a===q.correct?1:0); total+=1;
        }
      });
      return total>0?Math.round((pts/total)*100):null;
    };
    const sa=calcSc(sA); const sb=calcSc(sB);
    setSectionAScore(sa); setSectionBScore(sb);
    // Overall
    let totalPts=0; let totalQ=0;
    questions.forEach((q,i)=>{
      const a=answers[i];
      const isRec=isRecType(q);
      totalPts+=(isRec?(a===0?1:0):(a===q.correct?1:0)); totalQ+=1;
    });
    const pct=totalQ>0?Math.round((totalPts/totalQ)*100):100;
    setTestScore(pct); setPhase("test_result");
    if(pct>=TEST_PASS_THRESHOLD) submitSession(pct, sa, sb);
    else void saveFailedTestAttempt(pct, sa, sb);
  };

  /** Every question with its full wording, the options, the right answer and what the student chose — read by the admin / teacher review. */
  const buildQuestionLog=()=>questions.map((q,i)=>({
    id: q.id,
    type: q.type,
    section: q.section,
    isErrorFocused: q.isErrorFocused || false,
    answer_given: answers[i] ?? null,
    correct: (isRecType(q)) ? answers[i] === 0 : answers[i] === q.correct,
    prompt: q.prompt, promptLabel: q.promptLabel,
    options: q.options, correct_index: q.correct, correct_text: q.correctText,
    ...(q.listenText ? { listen_text: q.listenText } : {}),
    ...(q.recordPrompt ? { record_prompt: q.recordPrompt } : {}),
    ...(q.promptAr ? { prompt_ar: q.promptAr } : {}),
    ...(q.promptEn ? { prompt_en: q.promptEn } : {}),
    ...(q.promptSubEn ? { prompt_sub_en: q.promptSubEn } : {}),
    ...(q.optionsEn ? { options_en: q.optionsEn } : {}),
  }));

  /** A test the student did not pass is not a completed session, but staff still see the questions and answers. */
  const saveFailedTestAttempt=async(pct:number, sA:number|null, sB:number|null)=>{
    if(program) return;
try{
      const today=todayISO();
      let q=(supabase as any).from("hifdh_daily_logs").select("id,completed,session_data")
        .eq("student_id",userId).eq("log_date",today);
      if(assignment?.id) q=q.eq("assignment_id",assignment.id);
      const {data:cur}=await q.maybeSingle();
      if(!cur||cur.completed) return;
      const base=typeof cur.session_data==="string"?JSON.parse(cur.session_data):(cur.session_data||{});
      const {error}=await (supabase as any).from("hifdh_daily_logs").update({
        session_data:{...base, test_attempt_score:pct, test_attempt_section_a:sA, test_attempt_section_b:sB,
          test_attempt_at:new Date().toISOString(), question_log:buildQuestionLog()},
      }).eq("id",cur.id);
      if(error) console.warn("[HifdhDaily] test attempt save error:",error);
    }catch(e){ console.warn("[HifdhDaily] test attempt save exception:",e); }
  };
  const retryTest=()=>{
    skippedQRef.current = new Set();
    setAnswers(new Array(questions.length).fill(null)); setQIdx(0); setTestScore(null);
    setPhase("proctor_intro");
  };

  const submitSession=async(tScore:number, sA:number|null=null, sB:number|null=null)=>{
    setSubmitting(true); setSaveError(null);
    lastSubmitArgs.current=[tScore,sA,sB];
    const recAvg = recitationScore ?? (pageResults.length?Math.round(pageResults.reduce((s,r)=>s+r.score,0)/pageResults.length):tScore);
    const overall=Math.round((recAvg+tScore)/2);
    setFinalScore(overall);
    if(program){
      const words=pageResults.flatMap(r=>r.errorWords??[]).length;
      program.onComplete(overall, words);
      setSubmitting(false); setPhase("complete"); return;
    }
    const today=todayISO();
    const dur=Math.round((Date.now()-sessionStart.current)/1000);
    setFinalDur(dur);

    // Audio was already uploaded in mr.onstop via Promise.all — just read the ref.
    const audioStorageUrl: string|null = audioStorageUrlRef.current;

    // Preserve teacher override: if teacher already reviewed before re-completion, don't wipe their score
    const existingTeacherOverride = todayLog?.session_data?.teacher_override;
    const finalAvgScore = existingTeacherOverride ? existingTeacherOverride.score : overall;

    let saved=false;
    try {
      const {error:saveErr} = await (supabase as any).from("hifdh_daily_logs").upsert({
        student_id:userId, assignment_id:assignment?.id,
        log_date:today, pages_revised:todayPages.length,
        avg_score:finalAvgScore, duration_secs:dur, completed:true,
        session_data:{
          recitation_score:recAvg, test_score:tScore,
          section_a_score: sA, section_b_score: sB,
          pages_done:todayPages,
          audio_url: null,
          audio_path: audioStorageUrl,
          page_results:pageResults.map(r=>({
            pageNum:r.pageNum, score:r.score, errorWords:r.errorWords,
            ayahCorrectness: r.ayahCorrectness,
            transcript: r.transcript,
            grades: r.grades, extras: r.extras, grouped_recording: r.grouped_recording,
            ...(r.heard_words ? { heard_words: r.heard_words } : {}),
            ayahs: r.ayahs.map(a=>({
              text:a.text, numberInSurah:a.numberInSurah,
              surahName:a.surah?.englishName, surahNum:a.surah?.number,
            })),
          })),
          errors:pageResults.flatMap(r=>r.errorWords.map(w=>({word:w,page:r.pageNum}))).slice(0,20),
          proctoring: {
            tab_switches: tabSwitchCount,
            flagged: tabSwitchCount > 0,
            test_started_at: new Date().toISOString(),
          },
          question_log: buildQuestionLog(),
          // Preserve teacher override so it isn't wiped on re-completion
          ...(existingTeacherOverride ? { teacher_override: existingTeacherOverride } : {}),
        },
      },{onConflict:"student_id,assignment_id,log_date"});

      // Never show "complete" if the session wasn't actually stored.
      if(saveErr){
        console.error("[HifdhDaily] final save failed:", saveErr);
        setSaveError(saveErr.message || "Could not save your session.");
        setSubmitting(false);
        return;
      }
      saved=true;

      // Notify admins and assigned teacher
      const {data:pf}=await (supabase as any).from("profiles").select("full_name,assigned_teacher_id").eq("user_id",userId).maybeSingle();
      const name=(pf as any)?.full_name||"A student";
      const assignedTeacher=(pf as any)?.assigned_teacher_id;
      const modeLabel=assignment.mode==="juz"?"Juz":assignment.mode==="hizb"?"Hizb":"Surah";
      const items=assignment.selected_items.slice(0,3).join(", ");
      const msg=`${modeLabel} ${items} — Recitation: ${recAvg}% · Test: ${tScore}% · Overall: ${overall}% · ${todayPages.length} page${todayPages.length>1?"s":""} done`;
      const notifBase={title:`📖 ${name} completed Daily Hifdh Revision`,message:msg,type:"hifdh_complete",is_read:false,created_at:new Date().toISOString()};
      // Admins are notified by the DB trigger trg_notify_admin_hifdh_daily_submission (type
      // hifdh_submission), so only the assigned teacher is notified from here. Students can't read
      // admin rows in profiles (RLS), which is why the old client-side admin lookup returned nothing.
      const {data:admins}=await (supabase as any).rpc("admin_user_ids");
      const adminIds=(admins||[]).map((a:any)=>a.user_id);
      if(assignedTeacher && !adminIds.includes(assignedTeacher)){
        await (supabase as any).from("notifications").insert({...notifBase,user_id:assignedTeacher,link:"/teacher/hifdh"});
      }
    } catch(e){
      console.error("Submit error",e);
      if(!saved){ setSaveError("Could not save your session."); setSubmitting(false); return; }
    }
    setSubmitting(false); setPhase("complete");
  };

  /* ── Shared UI atoms ── */
  const BackBtn=({onClick}:{onClick:()=>void})=>(
    <button onClick={onClick} style={{width:36,height:36,borderRadius:10,border:"none",cursor:"pointer",
      background:"rgba(255,255,255,.12)",color:W,display:"flex",alignItems:"center",justifyContent:"center"}}>
      <ArrowLeft size={18}/>
    </button>
  );
  const ScoreRing=({pct}:{pct:number})=>{
    const pass=pct>=PASS_THRESHOLD;
    const col=pass?PASS:FAIL;
    const R=42; const C=2*Math.PI*R;
    return (
      <svg width={108} height={108} viewBox="0 0 108 108" style={{display:"block",margin:"0 auto 12px"}}>
        <circle cx={54} cy={54} r={R} fill="none" stroke={col+"22"} strokeWidth={10}/>
        <circle cx={54} cy={54} r={R} fill="none" stroke={col} strokeWidth={10}
          strokeDasharray={C} strokeDashoffset={C*(1-pct/100)}
          strokeLinecap="round" transform="rotate(-90 54 54)"
          style={{transition:"stroke-dashoffset .7s ease"}}/>
        <text x={54} y={50} textAnchor="middle" dominantBaseline="middle"
          fill={col} fontSize={22} fontWeight={900}>{pct}%</text>
        <text x={54} y={68} textAnchor="middle" dominantBaseline="middle"
          fill={col} fontSize={9} fontWeight={700}>{pass?"PASSED ✓":"TRY AGAIN"}</text>
      </svg>
    );
  };

  /* ── Wave bars ── */
  const Wave=()=>(
    <div style={{display:"flex",alignItems:"center",gap:3}}>
      {[14,22,32,40,28,36,20,30,16,24,38,18].map((h,i)=>(
        <div key={i} style={{
          width:4,height:h,borderRadius:3,background:PASS,
          animation:`wavePulse ${0.5+i*0.06}s ease-in-out ${i*0.05}s infinite`,
        }}/>
      ))}
    </div>
  );

  /* ── Quran page display — Mushaf-style ── */
  //
  // UNDERLINE RULES:
  //   Before recording  → NO underlines
  //   While recording   → NO underlines (blur/reveal only)
  //   After evaluation  → green=correct, red=missed
  //     (only when phase==="page_result" AND score !== null)
  //
  // BISMILLAH: rendered centred on its own line, separated from body.
  // LAYOUT: direction rtl, textAlign right (not justify), lineHeight 3.2.
  const QuranPage = () => {
    // Word statuses — only after final evaluation
    const evaluationReady = phase === "page_result" && score !== null && lastTranscript.length > 0;

    // ── Build flat token list, each token knows its mushaf line_number ──────
    type WordToken = {
      word: string; globalIdx: number; isLast: boolean;
      numberInSurah: number; isBismWord: boolean; line: number;
    };
    const tokens: WordToken[] = [];

    // Detect Bismillah opening
    const firstAyahNorm = pageAyahs.length > 0 ? normalizeArabic(pageAyahs[0].text) : "";
    const isBism = firstAyahNorm.length > 5 && firstAyahNorm.startsWith(normalizeArabic("بسم الله"));

    // Track global line progression from qurancdn word data
    let globalLine = 1;
    pageAyahs.forEach((a, ai) => {
      const rawWords = a.text.split(/\s+/).filter(Boolean);
      rawWords.forEach((w, wi) => {
        // Use qurancdn line_number when available; fallback to tracked global line
        const apiWord = a.words?.[wi];
        const lineNum = apiWord?.line_number ?? globalLine;
        globalLine = lineNum; // keep tracking for fallback
        tokens.push({
          word: w,
          globalIdx: tokens.length,
          isLast: wi === rawWords.length - 1,
          numberInSurah: a.numberInSurah,
          isBismWord: isBism && ai === 0,
          line: lineNum,
        });
      });
    });

    // ── Word statuses ────────────────────────────────────────────────────────
    // The Quran page only renders when NOT recording (see the render guard
    // below), so the only statuses that ever matter here are the post-
    // evaluation ones: green=correct, red=missing.
    type WordStatus = "correct" | "partial" | "missing" | "pending" | "none";
    const wordStatuses: WordStatus[] = tokens.map(() => "none");
    if (evaluationReady) {
      const ref = pageAyahs.map(a => a.text).join(" ");
      (ctcAnalysisFor(lastTranscript, ref)?.words ?? compareWords(ref, lastTranscript)).forEach((r, i) => {
        if (i < wordStatuses.length) wordStatuses[i] = r.grade === "ok" ? "correct" : r.grade === "close" ? "partial" : "missing";
      });
    }

    // Bismillah lives on its own line — keep separate
    const bismTokens = tokens.filter(t => t.isBismWord);
    const hasBism = bismTokens.length > 0;
    // All non-Bismillah tokens, in reading order — rendered as one flowing
    // justified paragraph (see "Mushaf body" below) instead of per-line blocks.
    const bodyTokens = tokens.filter(t => !t.isBismWord);

    const renderWord = (tok: WordToken) => {
      const st = wordStatuses[tok.globalIdx];
      // Color logic
      let color = "#1a0a00";
      let bg = "transparent";
      let blur = "none";
      let opacity = 1;
      let border = "none";

      if (evaluationReady) {
        if (st === "correct") { color = "#15803d"; bg = "#dcfce733"; border = "2px solid #16a34a"; }
        else if (st === "partial") { color = "#92400e"; bg = "#fef3c733"; border = "2px solid #d97706"; }
        else if (st === "missing") { color = "#b91c1c"; bg = "#fee2e233"; border = "2px solid #dc2626"; }
      }

      return (
        <span key={tok.globalIdx} style={{
          display: "inline-block",
          color,
          background: bg,
          filter: blur,
          opacity,
          borderBottom: border,
          paddingBottom: border !== "none" ? 2 : 0,
          borderRadius: 3,
          margin: "0 1px",
          transition: "color 0.35s ease, background 0.35s ease, filter 0.4s ease, opacity 0.4s ease",
        }}>{tok.word}</span>
      );
    };

    const renderAyahNum = (tok: WordToken) => {
      return (
        <span key={`n${tok.globalIdx}`} style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          width: 24, height: 24, borderRadius: "50%",
          border: `1.5px solid ${GOLD}`, background: "#fffdf6",
          fontSize: 10, color: GOLD, fontFamily: "'Amiri',serif",
          margin: "0 4px", verticalAlign: "middle", lineHeight: 1,
          filter: "none",
          opacity: 1,
          transition: "filter 0.4s ease, opacity 0.4s ease",
          flexShrink: 0,
        }}>{tok.numberInSurah}</span>
      );
    };

    if (fetchingPage) return (
      <div style={{display:"flex",justifyContent:"center",padding:40}}>
        <Loader2 size={28} color={GOLD} style={{animation:"spin .9s linear infinite"}}/>
      </div>
    );
    if (!pageAyahs.length) return (
      <div style={{padding:24,textAlign:"center",color:"#9CA3AF",fontSize:13}}>
        Could not load page — check internet connection.
      </div>
    );

    // ── Authentic Mushaf border pattern ──────────────────────────────────
    // A physical Mushaf has: thick outer gold border → gap → thin inner border
    // The page number sits centred at the top inside a medallion ornament.
    // Each line of text is fully justified (space-between) to fill the width,
    // matching the Madani Mushaf column layout exactly.
    return (
      <div style={{
        background: "#fdf8ee",
        borderRadius: 4,
        // Layered border: thick outer gold, narrow cream gap, thin inner gold
        border: `3px solid ${GOLD}cc`,
        boxShadow: `0 0 0 6px #fdf8ee, 0 0 0 7px ${GOLD}66, 0 6px 28px rgba(0,0,0,.18)`,
        overflow: "hidden",
        position: "relative",
        fontFamily: "'Amiri Quran','Amiri',serif",
      }}>
        {/* ── Corner rosettes (decorative) ── */}
        {["topLeft","topRight","bottomLeft","bottomRight"].map(corner => (
          <div key={corner} style={{
            position:"absolute",
            top: corner.startsWith("top") ? -1 : undefined,
            bottom: corner.startsWith("bottom") ? -1 : undefined,
            left: corner.endsWith("Left") ? -1 : undefined,
            right: corner.endsWith("Right") ? -1 : undefined,
            width: 18, height: 18,
            background: GOLD,
            clipPath: "polygon(50% 0%,100% 50%,50% 100%,0% 50%)",
            zIndex: 2,
          }}/>
        ))}

        {/* ── Page number medallion (top centre) ── */}
        <div style={{
          display:"flex", alignItems:"center", justifyContent:"center",
          padding:"8px 0 4px",
          background: `linear-gradient(to bottom,${GOLD}28,${GOLD}08)`,
          borderBottom: `1px solid ${GOLD}55`,
          gap: 10,
        }}>
          <span style={{color:`${GOLD}99`,fontSize:14}}>❧</span>
          <span style={{fontFamily:"'Amiri',serif",fontSize:12,fontWeight:700,color:GOLD,letterSpacing:2}}>
            {todayPages[pageIdx]}
          </span>
          <span style={{color:`${GOLD}99`,fontSize:14}}>❧</span>
        </div>

        {/* ── Surah name banner (when page starts a new surah) ── */}
        {pageAyahs[0]?.surah?.englishName && (
          <div style={{
            textAlign:"center",
            padding:"3px 10px",
            fontSize:10,
            fontWeight:700,
            color:`${GOLD}bb`,
            letterSpacing:1,
            fontFamily:"'Cairo',sans-serif",
            background: `linear-gradient(to right,transparent,${GOLD}10,transparent)`,
          }}>
            {pageAyahs[0].surah.englishName.toUpperCase()}
            {pageAyahs[pageAyahs.length-1]?.surah?.number !== pageAyahs[0]?.surah?.number &&
              ` — ${pageAyahs[pageAyahs.length-1].surah.englishName.toUpperCase()}`}
          </div>
        )}

        {/* ── Legend row (shown only after evaluation — QuranPage doesn't
              render while recording, so there's no "live" state to show) ── */}
        {evaluationReady && (
          <div style={{
            padding:"3px 14px",
            background:"#faf6ea",
            borderBottom:`1px solid ${GOLD}22`,
            display:"flex", alignItems:"center", justifyContent:"center", gap:16,
          }}>
            {evaluationReady && (
              <>
                <span style={{fontSize:9,color:"#15803d",fontWeight:800,display:"flex",alignItems:"center",gap:3}}>
                  <span style={{width:14,height:2.5,background:"#16a34a",borderRadius:1,display:"inline-block"}}/>
                  Correct
                </span>
                <span style={{fontSize:9,color:"#dc2626",fontWeight:800,display:"flex",alignItems:"center",gap:3}}>
                  <span style={{width:14,height:2.5,background:"#dc2626",borderRadius:1,display:"inline-block"}}/>
                  Missed
                </span>
              </>
            )}
          </div>
        )}

        {/* ── Inner gold rule ── */}
        <div style={{height:1,background:`linear-gradient(to right,transparent,${GOLD}88,transparent)`,margin:"0 14px"}}/>

        {/* ── Quran text body ── */}
        <div style={{padding:"14px 16px 10px"}}>

          {/* Bismillah — centred, visually distinct */}
          {hasBism && (
            <div style={{
              direction:"rtl",
              textAlign:"center",
              fontSize: 26,
              lineHeight: 3.0,
              marginBottom: 10,
              paddingBottom: 10,
              borderBottom: `1px solid ${GOLD}44`,
              letterSpacing: 1,
            }}>
              {bismTokens.map(tok => (
                <span key={tok.globalIdx} style={{display:"inline-block", margin:"0 1px"}}>
                  {renderWord(tok)}
                  {tok.isLast && renderAyahNum(tok)}
                </span>
              ))}
            </div>
          )}

          {/* ── Mushaf body: one flowing, justified paragraph (wraps naturally —
               same layout as the entrance exam recitation screen) ──────────────
               Previously this rendered one fixed-width flex row per mushaf line
               with `flexWrap:"nowrap"`, which forced lines wider than the
               viewport to overflow horizontally and get cut off on narrow
               phone screens. A single justified block avoids that entirely. */}
          <div style={{
            direction: "rtl",
            textAlign: "justify",
            lineHeight: 3.2,
            fontSize: 23,
            letterSpacing: 0.5,
            wordBreak: "normal",
            overflowWrap: "normal",
          }}>
            {bodyTokens.map(tok => (
              <React.Fragment key={tok.globalIdx}>
                <span style={{display: "inline-block"}}>
                  {renderWord(tok)}
                  {tok.isLast && renderAyahNum(tok)}
                </span>
                {" "}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* ── Inner gold rule (bottom) ── */}
        <div style={{height:1,background:`linear-gradient(to right,transparent,${GOLD}88,transparent)`,margin:"0 14px"}}/>

        {/* ── Page footer ornament ── */}
        <div style={{
          padding:"5px 0",
          textAlign:"center",
          color:`${GOLD}99`,
          fontSize:12,
          letterSpacing:6,
        }}>
          ❦
        </div>
      </div>
    );
  };


  /* ════ RENDER PHASES ════ */
  return (
    <div style={{position:"fixed",inset:0,zIndex:200,background:WARM,display:"flex",flexDirection:"column",
      fontFamily:"'Cairo',sans-serif",overscrollBehavior:"none"}}>
      <style>{`
        @keyframes spin  { to{transform:rotate(360deg)} }
        @keyframes wavePulse { 0%,100%{transform:scaleY(.4)} 50%{transform:scaleY(1)} }
        @keyframes micPulse { 0%{transform:scale(.85);opacity:.9} 100%{transform:scale(1.6);opacity:0} }
        @keyframes slideUp { from{transform:translateY(12px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes fadeIn  { from{opacity:0} to{opacity:1} }
        @keyframes barPulse { from{opacity:.55} to{opacity:1} }
        .ar-word { unicode-bidi: isolate; display: inline; }
      `}</style>

      {/* ── Focus Warning ── */}
      {focusWarning&&(
        <div style={{position:"fixed",top:0,left:0,right:0,zIndex:9999,background:FAIL,padding:"10px 16px",textAlign:"center"}}>
          <p style={{margin:0,fontWeight:900,fontSize:13,color:W}}>⚠️ Tab switch detected! ({tabSwitchCount}×) — Stay focused on the test</p>
        </div>
      )}

      {/* ── Return Banner: student navigated away and came back mid-test ── */}
      {returnBanner==="test"&&(
        <div style={{position:"fixed",inset:0,zIndex:9998,background:"rgba(0,0,0,.72)",
          display:"flex",alignItems:"center",justifyContent:"center",padding:24}}>
          <div style={{background:W,borderRadius:24,padding:"28px 24px",maxWidth:340,width:"100%",
            boxShadow:"0 24px 60px rgba(0,0,0,.4)",textAlign:"center"}}>
                <div style={{width:64,height:64,borderRadius:"50%",background:`${FAIL}12`,
                  border:`3px solid ${FAIL}`,display:"flex",alignItems:"center",justifyContent:"center",
                  margin:"0 auto 16px"}}>
                  <ShieldCheck size={28} color={FAIL}/>
                </div>
                <p style={{margin:"0 0 6px",fontWeight:900,fontSize:18,color:G1}}>Test Interrupted</p>
                <p style={{margin:"0 0 18px",fontSize:13,color:"#6B7280",lineHeight:1.6}}>
                  You left the test screen. For fairness, the test must <strong>start from scratch</strong>.
                  Your recitation progress is saved.
                </p>
                <button onClick={()=>{
                  setReturnBanner(null);
                  setAnswers(new Array(questions.length).fill(null));
                  setQIdx(0); setTestScore(null);
                  setPhase("proctor_intro");
                }} style={{width:"100%",padding:"14px",borderRadius:12,border:"none",cursor:"pointer",
                  background:`linear-gradient(135deg,${FAIL},#b91c1c)`,color:W,
                  fontWeight:900,fontSize:14,fontFamily:"inherit",
                  display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                  <RefreshCcw size={15}/> Restart Test
                </button>
          </div>
        </div>
      )}

      {/* ══ INTRO ══ */}
      {phase==="intro"&&(
        <>
          <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"14px 16px",
            display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
            <BackBtn onClick={()=>onClose(false)}/>
            <div style={{flex:1}}>
              <p style={{margin:0,fontWeight:900,fontSize:15,color:W,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>Today’s Revision</p>
              <p style={{margin:0,fontSize:10,color:`${GOLD}cc`,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                {program ? program.label : <>{assignment.mode==="juz"?"Juz":assignment.mode==="hizb"?"Hizb":"Surah"}{" "}
                {assignment.selected_items.slice(0,3).join(", ")} · {assignment.daily_pages} page{assignment.daily_pages>1?"s":""}/day</>}
              </p>
            </div>
            <div style={{fontFamily:"'Amiri',serif",color:GOLD,fontSize:"1.4em"}}>﷽</div>
          </div>
          <div style={{flex:1,overflowY:"auto",padding:"16px 16px 28px",display:"flex",flexDirection:"column",gap:14}}>

            {/* Today's pages card */}
            <div style={{borderRadius:20,overflow:"hidden",background:`linear-gradient(135deg,${G1},${G2})`,
              border:`1px solid ${GOLD}33`,boxShadow:"0 8px 32px rgba(0,0,0,.2)"}}>
              <div style={{padding:"18px 18px 14px",textAlign:"center"}}>
                <div style={{margin:"12px 0",padding:"14px",background:"rgba(255,255,255,.06)",borderRadius:14,
                  border:`1px solid ${GOLD}22`}}>
                  <p style={{margin:0,fontWeight:900,fontSize:26,color:W,letterSpacing:-.5}}>
                    Page{todayPages.length>1?"s":""}{" "}
                    {todayPages[0]}{todayPages.length>1?` – ${todayPages[todayPages.length-1]}`:""}
                  </p>
                  <p style={{margin:"4px 0 0",fontSize:11,color:`${GOLD}aa`}}>
                    of the Holy Qur'an
                  </p>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                  {[
                    {label:"Mode",    value:assignment.mode==="juz"?"Juz":assignment.mode==="hizb"?"Hizb":"Surah"},
                    {label:"Section", value:assignment.selected_items.slice(0,3).join(", ")+(assignment.selected_items.length>3?"…":"")},
                  ].map(s=>(
                    <div key={s.label} style={{padding:"8px",background:"rgba(255,255,255,.06)",borderRadius:10,
                      border:`1px solid rgba(255,255,255,.08)`}}>
                      <p style={{margin:0,fontSize:9,fontWeight:700,color:"rgba(255,255,255,.4)",
                        textTransform:"uppercase",letterSpacing:.5}}>{s.label}</p>
                      <p style={{margin:"2px 0 0",fontWeight:800,fontSize:13,color:W,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* How it works */}
            <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,padding:"14px 16px"}}>
              <p style={{margin:"0 0 12px",fontSize:10,fontWeight:800,color:G3,textTransform:"uppercase",letterSpacing:.6}}>
                Session Flow
              </p>
              {[
                {emoji:"📖",title:"Read the page",sub:"Study the Qur'an text shown on screen"},
                {emoji:"🎙️",title:"Recite aloud",sub:`Pages move on automatically — a page with more than ${MAX_PAGE_MISTAKES} mistakes is recited again; overall ≥${PASS_THRESHOLD}% to reach the test`},
                {emoji:"🎯",title:"Answer questions",sub:"MCQ from today's pages — ≥75% to pass"},
                {emoji:"✅",title:"Submit & done",sub:"Your teacher is notified automatically"},
              ].map((s,i)=>(
                <div key={i} style={{display:"flex",gap:12,padding:"9px 0",
                  borderBottom:i<3?"1px solid #F3F4F6":"none"}}>
                  <div style={{width:36,height:36,borderRadius:10,background:`${G1}0d`,
                    display:"flex",alignItems:"center",justifyContent:"center",fontSize:17,flexShrink:0}}>
                    {s.emoji}
                  </div>
                  <div style={{paddingTop:2}}>
                    <p style={{margin:0,fontWeight:700,fontSize:13,color:G1}}>{s.title}</p>
                    <p style={{margin:0,fontSize:11,color:"#9CA3AF"}}>{s.sub}</p>
                  </div>
                </div>
              ))}
            </div>

            {teacherNote(assignment.notes)&&(
              <div style={{padding:"12px 14px",borderRadius:12,background:`${GOLD}10`,
                border:`1px solid ${GOLD}33`}}>
                <p style={{margin:"0 0 4px",fontSize:10,fontWeight:800,color:"#92400E",
                  textTransform:"uppercase",letterSpacing:.5}}>📝 Teacher's Note</p>
                <p style={{margin:0,fontSize:12,color:"#78350F",lineHeight:1.6}}>{teacherNote(assignment.notes)}</p>
              </div>
            )}

            <button onClick={()=>setPhase("reading")}
              style={{padding:"15px",borderRadius:14,border:"none",cursor:"pointer",fontFamily:"inherit",
                background:`linear-gradient(135deg,${G2},${G3})`,color:W,fontWeight:900,fontSize:15,
                boxShadow:`0 4px 16px ${G1}66`,letterSpacing:.3}}>
              Begin Session →
            </button>
          </div>
        </>
      )}

      {/* ══ READING — Read & Reveal while reciting (the screen before Start Reciting is unchanged) ══ */}
      {phase==="reading"&&isRecording&&revealOn&&(
        <DailyReadReveal
          key={revealKey}
          ayahs={pageAyahs}
          pageNumbers={isGroup?todayPages:[todayPages[pageIdx]]}
          title={`${isGroup ? `Pages ${todayPages[0]} – ${todayPages[todayPages.length-1]}` : `Page ${todayPages[pageIdx]}`} — Recite Aloud`}
          subtitle={isGroup
            ? `${todayPages.length} pages · one recording${retryCount>0?` · Attempt ${retryCount+1}`:""}`
            : `Page ${pageIdx+1} of ${todayPages.length}${retryCount>0?` · Attempt ${retryCount+1}`:""}`}
          dots={!isGroup?{total:todayPages.length,idx:pageIdx}:null}
          backButton={<BackBtn onClick={leaveReveal}/>}
          recSecs={recSecs}
          paused={isPaused}
          onPause={revealPause}
          onResume={revealResume}
          onFinish={finishReveal}
          hideOutside={!!program}
          onRetry={retryReveal}
          handleRef={revealHandleRef}
          getMicLevel={()=>micLevelRef.current}
          onMicConflict={revealMicConflict}
          onAudioSilent={revealAudioSilent}
          audioOn={revealAudioOn}
          getAudioTrack={()=>micRef.current?.getAudioTracks()[0] ?? null}
        />
      )}

      {/* ══ READING ══ */}
      {phase==="reading"&&!(isRecording&&revealOn)&&(
        <>
          <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:isRecording?"14px 16px":"10px 14px",
            display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
            <BackBtn onClick={()=>{if(isPausedRef.current&&mediaRecRef.current){void leaveWhilePaused();return;}if(mediaRecRef.current&&mediaRecRef.current.state!=="inactive"){mediaRecRef.current.stop();mediaRecRef.current=null;}isPausedRef.current=false;setIsPaused(false);setIsRecording(false);clearInterval(timerRef.current);setPhase("intro");}}/>
            {!isRecording && (
              <div style={{flex:1,minWidth:0,display:"flex",alignItems:"center",gap:8}}>
                <Target size={15} color={GOLD} style={{flexShrink:0}}/>
                <span style={{fontSize:12,fontWeight:700,color:W,lineHeight:1.4}}>
                  {isGroup
                    ? `Recite all ${todayPages.length} pages in one recording — need ≥${PASS_THRESHOLD}% to proceed`
                    : `Recite Page ${todayPages[pageIdx]} clearly — more than ${MAX_PAGE_MISTAKES} mistakes means reciting it again`}
                  {retryCount>0?` · Attempt ${retryCount+1}`:""}
                </span>
              </div>
            )}
            {isRecording && (
            <div style={{flex:1}}>
              <p style={{margin:0,fontWeight:800,fontSize:14,color:W}}>
                {isGroup ? `Pages ${todayPages[0]} – ${todayPages[todayPages.length-1]}` : `Page ${todayPages[pageIdx]}`} — Recite Aloud
              </p>
              <p style={{margin:0,fontSize:10,color:`${GOLD}cc`}}>
                {isGroup
                  ? `${todayPages.length} pages · one recording${retryCount>0?` · Attempt ${retryCount+1}`:""}`
                  : `Page ${pageIdx+1} of ${todayPages.length}${retryCount>0?` · Attempt ${retryCount+1}`:""}`}
              </p>
            </div>
            )}
            {/* Page dots while recording (single-page flow only) */}
            {isRecording && !isGroup && (
            <div style={{display:"flex",gap:4}}>
              {todayPages.map((_,i)=>(
                <div key={i} style={{width:8,height:8,borderRadius:"50%",
                  background:i<pageIdx?PASS:i===pageIdx?GOLD:"rgba(255,255,255,.25)"}}/>
              ))}
            </div>
            )}
          </div>

          <div style={{flex:1,minHeight:0,overflow:"hidden",display:"flex",flexDirection:"column",background:"#fff"}}>

            {retryMsg&&retryCount>0&&(
              <div style={{margin:isRecording?"0 0 10px":"8px 14px 6px",flexShrink:0,padding:"10px 12px",borderRadius:12,background:`${GOLD}12`,
                border:`1.5px solid ${GOLD}44`,animation:"slideUp .3s ease"}}>
                <div style={{display:"flex",gap:8,alignItems:"flex-start"}}>
                  <Heart size={16} color={GOLD} style={{flexShrink:0,marginTop:1}}/>
                  <p style={{margin:0,fontSize:12,fontWeight:600,color:"#92400E",lineHeight:1.6}}>{retryMsg}</p>
                </div>
              </div>
            )}

            {/* Printed Madinah Mushaf page — ALWAYS full page: it takes all the room between the top bar and
                Start Reciting. Multi-page days swipe left/right (no buttons). */}
            {/* Pages after the first (single-page flow) stay HIDDEN until the student taps Start Reciting, so the
                next page is recited from memory and not read first. A retry (too many mistakes / redo from the
                summary) still shows the page: the student is told to "look over it once more". */}
            {!isRecording && todayPages.length > 0 && (() => {
              const hideNextPage = !isGroup && pageIdx > 0 && retryCount === 0 && redoIdx == null;
              if (hideNextPage) {
                return (
                  <div style={{flex:1,minHeight:0,display:"flex",flexDirection:"column",alignItems:"center",
                    justifyContent:"center",gap:10,padding:"0 28px",textAlign:"center",background:G0}}>
                    <div style={{width:64,height:64,borderRadius:"50%",background:`${GOLD}22`,
                      display:"flex",alignItems:"center",justifyContent:"center"}}>
                      <Mic size={28} color={GOLD}/>
                    </div>
                    <p style={{margin:0,fontWeight:900,fontSize:16,color:G1}}>
                      Page {pageIdx+1} of {todayPages.length}
                    </p>
                    <p style={{margin:0,fontSize:13,fontWeight:600,color:"#6B7280",lineHeight:1.7}}>
                      {autoNextPageRef.current
                        ? <>Opening the next page — carry on reciting from memory…</>
                        : <>The next page is hidden. Tap <strong>Start Reciting</strong> when you are ready and recite it from memory.</>}
                    </p>
                  </div>
                );
              }
              return (
                <div style={{flex:1,minHeight:0,position:"relative"}}>
                  {program ? <PortionStudy pages={todayPages} ranges={program.ranges}/> : <SwipePages key={`preview-${pagesKey}`}
                    pages={todayPages}
                    viewIdx={viewIdx} onView={setViewIdx}
                    onBg={setPrintedBg}/>}
                </div>
              );
            })()}
          </div>

          {/* Sticky bottom */}
          <div style={{padding:"12px 16px",background:W,borderTop:`1px solid ${BRD}`,flexShrink:0}}>
            {!isRecording
              ?(
(!readRevealSupported() && savedRec && (savedRec.page==null || savedRec.page===todayPages[isGroup?0:pageIdx]))
                  ? (
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>
                      <p style={{margin:0,fontSize:12,fontWeight:700,color:G1,textAlign:"center"}}>
                        Your recording is saved at {Math.floor(savedRec.secs/60).toString().padStart(2,"0")}:{(savedRec.secs%60).toString().padStart(2,"0")} — carry on where you stopped.
                      </p>
                      <button onClick={()=>startRecording(true)} disabled={fetchingPage||!pageAyahs.length}
                        style={{width:"100%",padding:"15px",borderRadius:14,border:"none",cursor:(fetchingPage||!pageAyahs.length)?"wait":"pointer",opacity:(fetchingPage||!pageAyahs.length)?.55:1,
                          background:`linear-gradient(135deg,${G2},${G3})`,color:W,fontWeight:900,fontSize:14,
                          display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontFamily:"inherit"}}>
                        <Play size={17}/> {(fetchingPage||!pageAyahs.length)?"Loading page…":"Resume Recording"}
                      </button>
                      <button onClick={discardSavedRec}
                        style={{width:"100%",padding:"10px",borderRadius:12,border:"none",background:"transparent",cursor:"pointer",
                          color:"#9CA3AF",fontWeight:700,fontSize:12,fontFamily:"inherit"}}>
                        Start over instead
                      </button>
                    </div>
                  )
                  :                 <button onClick={()=>startRecording()} disabled={fetchingPage||!pageAyahs.length}
                  style={{width:"100%",padding:"15px",borderRadius:14,border:"none",cursor:(fetchingPage||!pageAyahs.length)?"wait":"pointer",opacity:(fetchingPage||!pageAyahs.length)?.55:1,
                    background:`linear-gradient(135deg,${G2},${G3})`,color:W,fontWeight:900,fontSize:14,
                    display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontFamily:"inherit"}}>
                  <Mic size={17}/> {(fetchingPage||!pageAyahs.length)?"Loading page…":"Start Reciting"}
                </button>
              ):(
                <div style={{display:"flex",gap:10}}>
                  <button onClick={isPaused?resumeRecording:pauseRecording}
                    style={{flexShrink:0,minWidth:112,padding:"15px 16px",borderRadius:14,cursor:"pointer",
                      border:`1.5px solid ${isPaused?PASS:BRD}`,
                      background:isPaused?`linear-gradient(135deg,${G2},${G3})`:W,
                      color:isPaused?W:G1,fontWeight:900,fontSize:14,
                      display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontFamily:"inherit"}}>
                    {isPaused?<><Play size={17}/> Resume</>:<><Pause size={17}/> Pause</>}
                  </button>
                  <button onClick={handleStop}
                    style={{flex:1,padding:"15px",borderRadius:14,border:"none",cursor:"pointer",
                      background:FAIL,color:W,fontWeight:900,fontSize:14,
                      display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontFamily:"inherit"}}>
                    <MicOff size={17}/> Finished — Evaluate
                  </button>
                </div>
              )
            }
          </div>
        </>
      )}

      {/* ══ PAGE RESULT — transcribing loader ══ */}
      {phase==="page_result"&&!showSummary&&(score===null||!noApiWarning)&&(
        <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",
          justifyContent:"center",gap:16,background:G0,padding:32}}>
          <Loader2 size={40} color={GOLD} style={{animation:"spin .9s linear infinite"}}/>
          <p style={{margin:0,color:"#e5c76b",fontWeight:700,fontSize:15,textAlign:"center"}}>
            {todayPages.length>1?`Checking page ${redoIdx!=null?redoIdx+1:pageIdx+1} of ${todayPages.length}…`:"Checking your recitation…"}
          </p>
          <p style={{margin:0,color:"#9CA3AF",fontSize:12,textAlign:"center",lineHeight:1.7,maxWidth:280}}>
            Adding up your recitation — almost done.
          </p>
        </div>
      )}

      {/* ══ PAGE RESULT ══ */}
      {phase==="page_result"&&!showSummary&&score!==null&&noApiWarning&&(()=>{
        /* ── Build word results exactly as مراجعة does ── */
        const ref       = pageAyahs.map((a:any)=>a.text).join(" ");
        const analysis  = ctcAnalysisFor(lastTranscript, ref) ?? analyzeRecitation(ref, lastTranscript);
        const wordRes   = analysis.words;
        const correct   = wordRes.filter(w=>w.grade==="ok").length;
        const closeN    = wordRes.filter(w=>w.grade==="close").length;
        const missing   = wordRes.filter(w=>w.grade==="wrong"||w.grade==="missed").length;

        /* scoreColor buckets matching مراجعة */
        const sc = score>=85
          ? {bg:"#f0fdf4",border:"#16a34a",text:"#15803d"}
          : score>=70
          ? {bg:"#fefce8",border:"#ca8a04",text:"#854d0e"}
          : score>=50
          ? {bg:"#fff7ed",border:"#ea580c",text:"#9a3412"}
          : {bg:"#fef2f2",border:"#dc2626",text:"#991b1b"};

        const label = score>=85 ? "ممتاز — Excellent! 🌟"
          : score>=70 ? "جيد جداً — Very Good ✓"
          : score>=50 ? "جيد — Good, keep going 💪"
          : "يحتاج مراجعة — Needs more revision 🔄";

        return (
          <>
            {/* Header */}
            <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"14px 16px",
              display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
              <BackBtn onClick={()=>setPhase("reading")}/>
              <div style={{flex:1}}>
                <p style={{margin:0,fontWeight:800,fontSize:14,color:W}}>
                  {isGroup ? `Pages ${todayPages[0]} – ${todayPages[todayPages.length-1]}` : `Page ${todayPages[pageIdx]}`} — Result
                </p>
                <p style={{margin:0,fontSize:10,color:`${GOLD}cc`}}>
                  {score>=PASS_THRESHOLD?"Passed ✓":"Below pass mark — review & record again"}
                </p>
              </div>
              <div style={{padding:"6px 14px",borderRadius:20,fontWeight:900,fontSize:15,
                background:score>=PASS_THRESHOLD?PASS:FAIL,color:W,
                boxShadow:`0 2px 10px ${score>=PASS_THRESHOLD?PASS:FAIL}55`}}>
                {score}%
              </div>
            </div>

            {/* Zero-height anchor right under the header: the recording's mini player is pinned here while scrolling
                (it overlays the top of the body, so showing/hiding it never shifts the content) */}
            <div ref={setResultMiniHost} style={{position:"relative",height:0,flexShrink:0,zIndex:20}}/>

            {/* Scrollable body — exact مراجعة card sequence */}
            <div style={{flex:1,overflowY:"auto",WebkitOverflowScrolling:"touch",
              padding:"14px 14px 100px",display:"flex",flexDirection:"column",gap:12,
              background:"#f9f9f9",animation:"fadeIn .3s ease"}}>

              {/* 1 ── Score card (identical to مراجعة) */}
              <div style={{borderRadius:18,padding:"20px 16px",textAlign:"center",
                background:sc.bg,border:`2px solid ${sc.border}`}}>
                <div style={{fontSize:52,fontWeight:900,color:sc.text,lineHeight:1}}>{score}%</div>
                <div style={{fontSize:13,fontWeight:700,color:sc.text,marginTop:6}}>{label}</div>
                <div style={{display:"flex",justifyContent:"center",gap:20,marginTop:10,
                  fontSize:12,color:sc.text+"aa"}}>
                  <span>✅ {correct} correct</span>
                  {closeN>0&&<span>🟡 {closeN} one letter off</span>}
                  <span>❌ {missing} missing</span>
                </div>
              </div>

              {/* 2 ── Full audio playback — student can review before test */}
              {(savedAudioUrl||audioUrl)&&(
                <div style={{marginBottom:4}}>
                  <p style={{margin:"0 0 6px",fontSize:10,fontWeight:800,color:G3,textTransform:"uppercase",letterSpacing:.5}}>🎙️ Your Recitation — Listen & Review</p>
                  <FullAudioPlayer url={savedAudioUrl||audioUrl||""} miniHost={resultMiniHost} label={isGroup ? `Pages ${todayPages[0]} – ${todayPages[todayPages.length-1]} Recitation` : `Page ${todayPages[pageIdx]} Recitation`}/>
                </div>
              )}

              {/* 3 ── Word-by-word result: correct / close / wrong / missed, word error rate, */}
              {wordRes.length>0&&(
                <RecitationResultGrid
                  words={wordRes}
                  extras={analysis.extras}
                  heardText={lastTranscript}
                  showHeard={false}
                />
              )}

              {/* 5 ── Transcription unavailable — student-friendly message only.
                     Technical detail (which API/key) is for admins/teachers, not
                     students — it's saved as transcription_failed in session_data
                     and surfaced on the admin/teacher review pages instead. */}
              {noApiWarning && (
                <div style={{padding:"12px 14px",borderRadius:12,
                  background:"#FFF7ED",border:"1.5px solid #FED7AA",
                  display:"flex",gap:10,alignItems:"flex-start"}}>
                  <span style={{fontSize:18,flexShrink:0}}>⚠️</span>
                  <div>
                    <p style={{margin:"0 0 4px",fontSize:12,fontWeight:800,color:AMBER}}>
                      Couldn't Score This Recitation
                    </p>
                    <p style={{margin:0,fontSize:11,color:"#78350F",lineHeight:1.6}}>
                      Your audio was recorded and saved safely, but we weren't able to score it right now.
                      Please try recording again in a moment.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky bottom button */}
            <div style={{padding:"12px 16px",background:W,borderTop:`1px solid ${BRD}`,flexShrink:0}}>
              {score>=PASS_THRESHOLD?(
                <button onClick={acceptPage}
                  style={{width:"100%",padding:"15px",borderRadius:14,border:"none",cursor:"pointer",
                    background:`linear-gradient(135deg,${PASS},#15803d)`,color:W,
                    fontWeight:900,fontSize:15,fontFamily:"inherit",
                    display:"flex",alignItems:"center",justifyContent:"center",gap:8,
                    boxShadow:`0 4px 16px ${PASS}44`}}>
                  <CheckCircle2 size={18}/>
                  {!isGroup && pageIdx+1<todayPages.length?"Continue to Next Page →":"Proceed to Test →"}
                </button>
              ):(
                <button onClick={retryPage}
                  style={{width:"100%",padding:"15px",borderRadius:14,border:"none",cursor:"pointer",
                    background:`linear-gradient(135deg,${FAIL},#b91c1c)`,color:W,
                    fontWeight:900,fontSize:15,fontFamily:"inherit",
                    display:"flex",alignItems:"center",justifyContent:"center",gap:8,
                    boxShadow:`0 4px 16px ${FAIL}44`}}>
                  <Mic size={18}/>
                  Record Again — Need {PASS_THRESHOLD}% to pass
                </button>
              )}
            </div>
          </>
        );
      })()}


      {/* ══ COMBINED RESULT — shown once, after the last assigned page ══ */}
      {phase==="page_result"&&showSummary&&(()=>{
        const avg = pageResults.length ? Math.round(pageResults.reduce((a,r)=>a+r.score,0)/pageResults.length) : 0;
        const passedAll = avg >= PASS_THRESHOLD;
        const failed = passedAll ? [] : pageResults.map((r,i)=>({r,i})).filter(x=>x.r.score<PASS_THRESHOLD);
        const sc = avg>=85 ? {bg:"#f0fdf4",border:"#16a34a",text:"#15803d"}
          : avg>=70 ? {bg:"#fefce8",border:"#ca8a04",text:"#854d0e"}
          : avg>=50 ? {bg:"#fff7ed",border:"#ea580c",text:"#9a3412"}
          : {bg:"#fef2f2",border:"#dc2626",text:"#991b1b"};
        return (
          <>
            <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"14px 16px",
              display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
              <div style={{flex:1}}>
                <p style={{margin:0,fontWeight:800,fontSize:14,color:W}}>
                  {pageResults.length>1?`Pages ${pageResults[0].pageNum} – ${pageResults[pageResults.length-1].pageNum}`:`Page ${pageResults[0]?.pageNum}`} — Result
                </p>
                <p style={{margin:0,fontSize:10,color:`${GOLD}cc`}}>
                  {passedAll?"Passed ✓":`Overall is below ${PASS_THRESHOLD}% — recite the marked page${failed.length>1?"s":""} again`}
                </p>
              </div>
              <div style={{padding:"6px 14px",borderRadius:20,fontWeight:900,fontSize:15,
                background:passedAll?PASS:FAIL,color:W}}>{avg}%</div>
            </div>
            <div style={{flex:1,overflowY:"auto",WebkitOverflowScrolling:"touch",padding:"14px 14px 100px",
              display:"flex",flexDirection:"column",gap:12,background:"#f9f9f9",animation:"fadeIn .3s ease"}}>
              <div style={{borderRadius:18,padding:"20px 16px",textAlign:"center",background:sc.bg,border:`2px solid ${sc.border}`}}>
                <div style={{fontSize:52,fontWeight:900,color:sc.text,lineHeight:1}}>{avg}%</div>
                <div style={{fontSize:13,fontWeight:700,color:sc.text,marginTop:6}}>Average across {pageResults.length} page{pageResults.length>1?"s":""}</div>
              </div>
              {pageResults.map((r,i)=>{
                const ok = passedAll || r.score>=PASS_THRESHOLD;
                return (
                  <div key={i} style={{display:"flex",alignItems:"center",gap:12,padding:"12px 14px",borderRadius:14,
                    background:W,border:`1.5px solid ${ok?`${PASS}55`:`${FAIL}55`}`}}>
                    <div style={{flex:1}}>
                      <p style={{margin:0,fontWeight:800,fontSize:14,color:G1}}>Page {r.pageNum}</p>
                      <p style={{margin:0,fontSize:11,color:ok?PASS:FAIL,fontWeight:700}}>{ok?(r.score>=PASS_THRESHOLD?"Passed ✓":"Counted in the overall"):`Below ${PASS_THRESHOLD}% — recite again`}</p>
                    </div>
                    <div style={{fontWeight:900,fontSize:18,color:ok?PASS:FAIL}}>{r.score}%</div>
                    {!ok&&(
                      <button onClick={()=>redoPage(i)}
                        style={{padding:"8px 12px",borderRadius:10,border:"none",cursor:"pointer",fontFamily:"inherit",
                          background:FAIL,color:W,fontWeight:800,fontSize:12,display:"flex",alignItems:"center",gap:6}}>
                        <Mic size={14}/> Again
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <div style={{padding:"12px 16px",background:W,borderTop:`1px solid ${BRD}`,flexShrink:0}}>
              <button onClick={proceedToTest} disabled={!passedAll}
                style={{width:"100%",padding:"15px",borderRadius:14,border:"none",fontFamily:"inherit",
                  cursor:passedAll?"pointer":"not-allowed",opacity:passedAll?1:.45,
                  background:`linear-gradient(135deg,${PASS},#15803d)`,color:W,fontWeight:900,fontSize:15,
                  display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                <CheckCircle2 size={18}/> Proceed to Test →
              </button>
            </div>
          </>
        );
      })()}

      {/* ══ PRE-TEST REVIEW ══ */}
      {phase==="pre_test_review"&&(
        <>
          <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"14px 16px",
            display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
            <div style={{width:36,height:36,borderRadius:10,background:`${GOLD}22`,
              display:"flex",alignItems:"center",justifyContent:"center"}}>
              <Eye size={18} color={GOLD}/>
            </div>
            <div style={{flex:1}}>
              <p style={{margin:0,fontWeight:800,fontSize:14,color:W}}>Pre-Test Review</p>
              <p style={{margin:0,fontSize:10,color:`${GOLD}cc`}}>Listen to your recitation first</p>
            </div>
          </div>
          <PreTestReview
            audioUrl={savedAudioUrl}
            pageResults={pageResults}
            onContinue={()=>setPhase("proctor_intro")}
          />
        </>
      )}

      {/* ══ PROCTOR INTRO ══ */}
      {phase==="proctor_intro"&&(
        <>
          <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"14px 16px",
            display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
            <div style={{width:36,height:36,borderRadius:10,background:"#7c3aed22",
              display:"flex",alignItems:"center",justifyContent:"center"}}>
              <ShieldCheck size={18} color="#7c3aed"/>
            </div>
            <div style={{flex:1}}>
              <p style={{margin:0,fontWeight:800,fontSize:14,color:W}}>Test Proctoring</p>
              <p style={{margin:0,fontSize:10,color:`${GOLD}cc`}}>Read carefully before beginning</p>
            </div>
          </div>
          <ProctoringIntro
            countA={(questions.length>0?questions:previewQs).filter(q=>q.section==="A").length}
            countB={(questions.length>0?questions:previewQs).filter(q=>q.section==="B").length}
            onReady={()=>{
              if(questions.length===0){
                const qs=previewQs.length?previewQs:buildQuestions(pageResults,juzAyahs,tafsirMap,wordsList,aiFacts);
                setQuestions(qs);
                setAnswers(new Array(qs.length).fill(null));
                setQIdx(0); setTestScore(null);
              }
              setPhase("testing");
            }}
          />
        </>
      )}

      {/* ══ TEST QUESTION READ & REVEAL ══ */}
      {phase==="testing"&&testScore===null&&qRevealOn&&(
        <div style={{position:"fixed",inset:0,zIndex:300,background:W,display:"flex",flexDirection:"column",fontFamily:"'Cairo',sans-serif"}}>
          <DailyReadReveal
            key={qRevealKey}
            ayahs={questions[qIdx]?.revealAyahs ?? []}
            pageNumbers={questions[qIdx]?.revealPageNumbers ?? []}
            textOnly={!questions[qIdx]?.revealPageNumbers?.length}
            title={`${questions[qIdx]?.section==="A"?"Section A":"Section B"} — Q${qIdx+1}/${questions.length}`}
            subtitle={questions[qIdx]?.recordPrompt || `Recite ${questions[qIdx]?.revealAyahs?.length ?? 1} complete verse${(questions[qIdx]?.revealAyahs?.length ?? 1)===1?"":"s"}`}
            backButton={<span/>}
            recSecs={qRecSecs}
            paused={qRevealPaused}
            onPause={pauseQReveal}
            onResume={resumeQReveal}
            onFinish={finishQReveal}
            onRetry={retryQReveal}
            handleRef={qRevealHandleRef}
            getMicLevel={()=>0}
            onMicConflict={()=>{}}
            onAudioSilent={()=>{}}
            audioOn={false}
            showContext
            contextVerses={questions[qIdx]?.listenSurahNum&&questions[qIdx]?.listenAyahNum
              ?[{surah:questions[qIdx].listenSurahNum!,ayah:questions[qIdx].listenAyahNum!}]:[]}
          />
        </div>
      )}

      {/* ══ TEST — FULL-PAGE RECITATION SCREEN (every spoken-answer question) ══
          The whole Mushaf page is concealed; only the cue verse uncovers as the reciter plays it. The instruction sits in
          the header, never on the page. When the reciter finishes the student taps Start Reciting in the footer, recites
          (Read & Reveal), and the next question opens by itself. */}
      {phase==="testing"&&testScore===null&&!qRevealOn&&questions.length>0&&hasReciterCue(questions[qIdx])
        &&readRevealSupported()&&!!questions[qIdx]?.revealAyahs?.length&&(()=>{
        const q=questions[qIdx];
        const hot=timerRunning&&qTimeLeft<=10;
        const col=!timerRunning?"#9CA3AF":hot?"#dc2626":GOLD;
        return(
        <div style={{position:"fixed",inset:0,zIndex:300,background:W,display:"flex",flexDirection:"column",fontFamily:"'Cairo',sans-serif"}}>
          <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"8px 12px",display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
            <div style={{flex:1,minWidth:0}}>
              <p style={{margin:0,fontWeight:800,fontSize:13,color:W,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>
                {q.section==="A"?"Section A":"Section B"} — Q{qIdx+1}/{questions.length}
                {q.isErrorFocused&&<span style={{marginLeft:6,fontSize:10,fontWeight:800,color:"#FCA5A5"}}>• error area</span>}
              </p>
              <p style={{margin:"2px 0 0",fontSize:10.5,lineHeight:1.35,color:`${GOLD}dd`}}>
                {q.recordPrompt||"Listen, then recite the next verses from memory"}
              </p>
            </div>
            <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:4,flexShrink:0}}>
              {qTimeLeft>0&&(
                <span style={{display:"flex",alignItems:"center",gap:4,padding:"3px 9px",borderRadius:20,
                  background:hot?"#dc262633":"rgba(255,255,255,.08)",border:`1px solid ${hot?"#dc262666":`${GOLD}44`}`}}>
                  <TimerIcon size={11} color={col}/>
                  <span style={{fontSize:12,fontWeight:900,fontVariantNumeric:"tabular-nums",color:col}}>0:{qTimeLeft.toString().padStart(2,"0")}</span>
                </span>
              )}
              <button type="button" onClick={()=>reciterCtlRef.current?.replay()} disabled={isSpeaking}
                style={{padding:"2px 9px",borderRadius:20,border:`1px solid ${GOLD}55`,background:"transparent",color:GOLD,
                  fontSize:10,fontWeight:800,cursor:isSpeaking?"default":"pointer",opacity:isSpeaking?.5:1,fontFamily:"inherit",whiteSpace:"nowrap"}}>
                {isSpeaking?"🔊 Playing…":"↻ Replay reciter"}
              </button>
            </div>
          </div>
          <div style={{height:3,background:"rgba(0,0,0,.06)",flexShrink:0}}>
            <div style={{height:"100%",width:`${((qIdx+1)/questions.length)*100}%`,background:`linear-gradient(to right,${GOLD},${G3})`,transition:"width .3s"}}/>
          </div>
          <div style={{flex:1,minHeight:0,position:"relative"}}>
            <HifdhReciterMushaf
              key={`${qIdx}:${q.listenSurahNum}:${q.listenAyahNum}`}
              bare autoPlay controlRef={reciterCtlRef}
              surah={q.listenSurahNum!} ayah={q.listenAyahNum!}
              onStart={()=>{setIsSpeaking(true);setListenDone(false);}}
              onDone={()=>{setIsSpeaking(false);setListenDone(true);}}
              onFail={()=>{setIsSpeaking(false);setListenError(true);}}
            />
          </div>
          <div style={{padding:"6px 12px",paddingBottom:"max(6px, env(safe-area-inset-bottom))",background:W,borderTop:`1px solid ${BRD}`,flexShrink:0}}>
            <div style={{display:"flex",gap:8}}>
              <button onClick={()=>{skippedQRef.current.add(qIdx);const i=qIdx;setAnswers(prev=>{const a=[...prev];a[i]=1;return a;});setTimeout(()=>nextQRef.current(),50);}}
                style={{flexShrink:0,minWidth:76,height:42,padding:"0 12px",borderRadius:12,border:`1.5px solid ${BRD}`,background:W,color:"#6B7280",
                  fontWeight:800,fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>
                Skip
              </button>
              <button onClick={startQReveal} disabled={!listenGateOpen}
                style={{flex:1,minWidth:0,height:42,borderRadius:12,border:"none",cursor:listenGateOpen?"pointer":"wait",
                  background:listenGateOpen?`linear-gradient(135deg,${G2},${G3})`:"#D1D5DB",color:W,fontWeight:900,fontSize:14,
                  display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontFamily:"inherit",whiteSpace:"nowrap"}}>
                <Mic size={16}/> {listenGateOpen?"Start Reciting":"Listening to the reciter…"}
              </button>
            </div>
          </div>
        </div>);
      })()}

      {/* ══ TESTING ══ */}
      {phase==="testing"&&testScore===null&&!qRevealOn&&!(questions.length>0&&hasReciterCue(questions[qIdx])&&readRevealSupported()&&!!questions[qIdx]?.revealAyahs?.length)&&(
        questions.length>0?(
          <>
            {hifdhProctoringEnabled&&(
              <ProctoringOverlay
                cameraReady={procState.cameraReady}
                faceDetected={procState.faceDetected}
                integrityScore={procState.integrityScore}
                suspicionLevel={procState.suspicionLevel}
                strikes={procState.strikes}
                maxStrikes={procState.maxStrikes}
                violations={procState.violations}
                lastWarningType={procState.lastWarningType}
                tooClose={procState.tooClose}
                audioMonitoring={procState.audioMonitoring}
                recentViolations={procState.recentViolations}
                getStream={procState.getStream}
                attemptId={proctoringConfig.attemptId}
                onPointDeduction={()=>{}}
              />
            )}
            <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"14px 16px",
              display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
              <div style={{width:36,height:36,borderRadius:10,background:`${GOLD}22`,
                display:"flex",alignItems:"center",justifyContent:"center"}}>
                <Target size={18} color={GOLD}/>
              </div>
              <div style={{flex:1}}>
                <p style={{margin:0,fontWeight:800,fontSize:14,color:W}}>
                  {questions[qIdx]?.section==="A"?"Section A":"Section B"} — Q{qIdx+1}/{questions.length}
                </p>
                <p style={{margin:0,fontSize:10,color:`${GOLD}cc`}}>
                  {questions[qIdx]?.section==="A"?"Today's pages, weak verses & page transitions":"Previous memorisation & reverse recall"}
                </p>
              </div>
              <div style={{padding:"3px 10px",borderRadius:8,fontSize:10,fontWeight:900,
                background:questions[qIdx]?.section==="A"?`${GOLD}22`:"#7c3aed22",
                color:questions[qIdx]?.section==="A"?GOLD:"#7c3aed",
                border:`1px solid ${questions[qIdx]?.section==="A"?GOLD:"#7c3aed"}44`}}>
                §{questions[qIdx]?.section}
              </div>
              {qTimeLeft>0&&(()=>{
                const hot=timerRunning&&qTimeLeft<=10;
                const col=!timerRunning?"#9CA3AF":hot?"#dc2626":GOLD;
                return(
                <div style={{display:"flex",alignItems:"center",gap:4,padding:"3px 9px",borderRadius:8,
                  background:hot?"#dc262633":timerRunning?`${GOLD}1a`:"rgba(255,255,255,.08)",
                  border:`1px solid ${hot?"#dc262666":timerRunning?`${GOLD}44`:"rgba(255,255,255,.18)"}`}}>
                  <TimerIcon size={11} color={col}/>
                  <span style={{fontSize:11,fontWeight:900,fontVariantNumeric:"tabular-nums",color:col}}>
                    0:{qTimeLeft.toString().padStart(2,"0")}
                  </span>
                </div>);
              })()}
            </div>

            <div style={{flex:1,overflowY:"auto",WebkitOverflowScrolling:"touch",padding:"16px 16px 28px",
              display:"flex",flexDirection:"column",gap:14,overscrollBehavior:"contain"}}>
              {/* Error-focus badge */}
              {questions[qIdx]?.isErrorFocused&&(
                <div style={{padding:"8px 12px",borderRadius:10,background:"#FEF2F210",border:"1px solid #FECACA",display:"flex",alignItems:"center",gap:6}}>
                  <AlertCircle size={13} color={FAIL}/>
                  <p style={{margin:0,fontSize:11,fontWeight:700,color:FAIL}}>This question targets an area where you made errors during recitation</p>
                </div>
              )}
              {/* Section divider */}
              {qIdx>0&&questions[qIdx]?.section!==questions[qIdx-1]?.section&&(
                <div style={{padding:"10px 12px",borderRadius:10,background:"#7c3aed18",border:"1px solid #7c3aed33",display:"flex",alignItems:"center",gap:8}}>
                  <BookMarked size={14} color="#7c3aed"/>
                  <p style={{margin:0,fontSize:12,fontWeight:800,color:"#7c3aed"}}>Section B: Juz Review — Questions from the beginning of your programme</p>
                </div>
              )}
              {/* Progress bar */}
              <div style={{height:4,borderRadius:4,background:"#E5E7EB",overflow:"hidden"}}>
                <div style={{height:"100%",borderRadius:4,
                  background:`linear-gradient(to right,${GOLD},${G3})`,
                  width:`${((qIdx+1)/questions.length)*100}%`,transition:"width .3s"}}/>
              </div>
              {/* Dot row */}
              <div style={{display:"flex",gap:6,justifyContent:"center"}}>
                {questions.map((_,i)=>(
                  <div key={i} style={{width:9,height:9,borderRadius:"50%",
                    background:i<qIdx?PASS:i===qIdx?GOLD:BRD,transition:"background .2s"}}/>
                ))}
              </div>

              {(()=>{
                const q=questions[qIdx]; const ans=answers[qIdx];
                const isRecQ = isRecType(q);
                const isListenQ = isListenType(q);
                const isListenRec = q.type==="listen_record";

                // ── Type label ───────────────────────────────────
                const typeLabel =
                  q.type==="mcq_next"       ?"🔤 What comes after this?"
                  :q.type==="mcq_blank"     ?"✏️ Fill in the missing word"
                  :q.type==="mcq_continuation"?"⚠️ Continue from error area"
                  :q.type==="record_continue"?"🎙️ Recall and continue from the displayed cue"
                  :q.type==="record_complete"?"🎙️ Record the missing verses"
                  :q.type==="listen_record" ?"👂 Listen, then recite — the reciter stops, you continue"
                  :q.type==="listen_choose" ?"👂 Listen — what comes after the reciter stops?"
                  :q.type==="tafsir_verse"  ?"📖 Tafseer — التفسير"
                  :q.type==="tafsir_meaning"?"📖 Tafseer — التفسير"
                  :q.type==="quiz_fact"     ?"📚 Knowledge — المعرفة"
                  :"What comes next?";
                const isTafsir = q.type==="tafsir_verse"||q.type==="tafsir_meaning";
                const isFact = q.type==="quiz_fact";

                return(
                  <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,
                    boxShadow:"0 2px 12px rgba(0,0,0,.07)"}}>
                    {/* Header */}
                    <div style={{padding:"14px 16px",background:`${G1}0a`,borderBottom:`1px solid ${BRD}`}}>
                      <p style={{margin:"0 0 4px",fontSize:9,fontWeight:800,color:"#9CA3AF",
                        textTransform:"uppercase",letterSpacing:.5}}>{q.promptLabel}</p>
                      <p style={{margin:"0 0 8px",fontSize:11,fontWeight:700,
                        color:isRecQ?GOLD:isListenQ?PURPLE:G2}}>{typeLabel}</p>
                      {/* Prompt */}
                      {isTafsir&&(
                        <div style={{margin:"0 0 10px",padding:"10px 12px",borderRadius:12,background:`${G1}0d`,border:`1px solid ${BRD}`}}>
                          <p style={{...arProse(18,1.9),margin:0,fontWeight:700,color:G1}}>{q.promptAr}</p>
                          <p style={{margin:"5px 0 0",fontSize:13,fontWeight:600,color:"#4B5563",textAlign:"left",direction:"ltr"}}>{q.promptEn}</p>
                        </div>
                      )}
                      {isFact&&(
                        <div style={{margin:"0 0 4px",padding:"10px 12px",borderRadius:12,background:`${G1}0d`,border:`1px solid ${BRD}`}}>
                          <p style={{margin:0,fontSize:15,fontWeight:800,color:G1,textAlign:"left",direction:"ltr",lineHeight:1.5}}>{q.promptEn}</p>
                          {q.promptAr&&<p style={{...arProse(16,1.8),margin:"2px 0 0",fontWeight:600,color:"#4B5563"}}>{q.promptAr}</p>}
                          {q.prompt&&<p style={{...arQuran(28,2.4),margin:"8px 0 0",textAlign:"center"}}>{q.prompt}</p>}
                        </div>
                      )}
                      {isListenRec&&q.recordPrompt&&(
                        <div style={{margin:"0 0 10px",padding:"10px 12px",borderRadius:10,background:GOLD+"0d",border:"1px solid "+GOLD+"33"}}>
                          <p style={{margin:0,fontSize:12,color:"#78350F",fontWeight:700,lineHeight:1.6}}>🎙️ {q.recordPrompt}</p>
                        </div>
                      )}
                      {isListenQ?(
                        isListenRec?(
                          <>
                            <HifdhReciterMushaf
                              key={`${q.listenSurahNum}:${q.listenAyahNum}`}
                              surah={q.listenSurahNum!}
                              ayah={q.listenAyahNum!}
                              onStart={()=>{setIsSpeaking(true);setListenDone(false);}}
                              onDone={()=>{setIsSpeaking(false);setListenDone(true);}}
                              onFail={()=>{setIsSpeaking(false);setListenError(true);}}
                            />
                            <p style={{margin:"4px 0 0",fontSize:12,fontWeight:800,color:listenDone? "#15803d":PURPLE}}>
                              {listenDone?"✓ Reciter finished — now recite the next verses":"Follow the highlighted words as the reciter reads."}
                            </p>
                            <button onClick={()=>setShowListenText(v=>!v)}
                              style={{margin:"2px 0 0",padding:0,border:"none",background:"transparent",cursor:"pointer",
                                fontSize:11,fontWeight:700,color:G3,textDecoration:"underline",fontFamily:"inherit"}}>
                              {showListenText?"Hide the verse text":"Can't hear? Show the verse text"}
                            </button>
                            {showListenText&&<p style={{...arQuran(24,2.5),margin:"8px 0 0"}}>{q.prompt}</p>}
                          </>
                        ):(
                          <div style={{display:"flex",alignItems:"center",gap:10}}>
                            <button onClick={()=>playListenAudio(q.listenText||q.prompt, q.listenSurahNum, q.listenAyahNum, q.listenGlobalNum)}
                              disabled={isSpeaking||listenLoading}
                              style={{flexShrink:0,width:52,height:52,borderRadius:"50%",border:"none",cursor:(isSpeaking||listenLoading)?"default":"pointer",
                                background:(isSpeaking||listenLoading)?`${PURPLE}22`:`linear-gradient(135deg,${PURPLE},#6d28d9)`,
                                display:"flex",alignItems:"center",justifyContent:"center",
                                boxShadow:(isSpeaking||listenLoading)?"none":`0 3px 12px ${PURPLE}55`}}>
                              {listenLoading?<Loader2 size={18} color={PURPLE} style={{animation:"spin .9s linear infinite"}}/>:isSpeaking?<span>•••</span>:<Play size={16} color={W} style={{marginLeft:2}}/>}
                            </button>
                            <div><p style={{margin:0,fontSize:12,fontWeight:700,color:listenError?FAIL:PURPLE}}>
                              {listenLoading?"Loading the verse…":isSpeaking?"Playing…":listenError?"⚠ Audio failed — tap to retry":listenDone?"✓ Heard — now choose what comes next":"Tap to hear the verse — your time starts when it ends"}
                            </p></div>
                          </div>
                        )
                      ):q.type==="tafsir_meaning"?(
                        <div>
                          <p style={{...arProse(19,2.0),margin:0,color:"#4B5563"}}>{q.prompt}</p>
                          {q.promptSubEn&&<p style={{margin:"6px 0 0",fontSize:13,lineHeight:1.6,fontWeight:600,color:"#111827",textAlign:"left",direction:"ltr"}}>{q.promptSubEn}</p>}
                        </div>
                      ):isFact?null:(
                        <p style={{...arQuran(q.snippet?26:24,q.snippet?2.4:2.5),margin:0}}>
                          {q.prompt}
                        </p>
                      )}
                    </div>

                    {/* ── MCQ options ── */}
                    {!isRecQ&&(
                      <div style={{padding:"12px 14px",display:"flex",flexDirection:"column",gap:8}}>
                        {q.options.map((opt,oi)=>(
                          <button key={oi} onClick={()=>pickAnswer(oi)}
                            style={{
                              width:"100%",padding:"12px 16px",borderRadius:12,cursor:"pointer",
                              textAlign:isFact?"left":"right",direction:isFact?"ltr":"rtl",
                              border:`2px solid ${ans===oi?G2:BRD}`,
                              background:ans===oi?`${G1}12`:WARM,
                              transition:"background .15s,border-color .15s",
                            }}>
                            {/* Tafseer explanations: English first (easier to follow), Arabic underneath.
                                Tafseer→verse questions keep the Arabic verse first, English meaning under it. */}

                            <span style={{display:"block",...(isFact?{fontSize:14.5,lineHeight:1.55,color:"#111827"}:isTafsir&&q.type==="tafsir_verse"?{...arProse(16,1.9),color:"#4B5563"}:arQuran(isTafsir?22:22,2.4)),
                              fontWeight:ans===oi?700:400}}>{opt}</span>
                            {isTafsir&&q.optionsEn?.[oi]&&(
                              <span style={{display:"block",marginTop:4,fontSize:12.5,lineHeight:1.5,color:"#4B5563",textAlign:"left",direction:"ltr"}}>
                                {q.optionsEn[oi]}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* ── Record answer ── */}
                    {isRecQ&&(
                      <div style={{padding:"14px",display:"flex",flexDirection:"column",gap:12}}>
                        {!isListenRec&&<div style={{padding:"10px 12px",borderRadius:10,
                          background:`${GOLD}0d`,border:`1px solid ${GOLD}33`}}>
                          <p style={{margin:0,fontSize:12,color:"#78350F",fontWeight:600,lineHeight:1.6}}>
                            🎙️ {q.recordPrompt||"Record what comes after the shown text"}
                          </p>
                        </div>}
                        {qRecErr&&!qChecking&&!qRecording&&(
                          <div style={{padding:"10px 12px",borderRadius:10,background:"#FEF2F2",border:"1px solid #FECACA"}}>
                            <p style={{margin:0,fontSize:12,fontWeight:700,color:FAIL,lineHeight:1.5}}>⚠ {qRecErr}</p>
                          </div>
                        )}
                        {qChecking&&(
                          <div style={{padding:"14px",borderRadius:12,background:`${GOLD}0d`,border:`1px solid ${GOLD}33`,
                            display:"flex",alignItems:"center",gap:10}}>
                            <Loader2 size={18} color={GOLD} style={{animation:"spin .9s linear infinite",flexShrink:0}}/>
                            <p style={{margin:0,fontSize:12.5,fontWeight:700,color:"#78350F",lineHeight:1.5}}>
                              Checking your answer…
                            </p>
                          </div>
                        )}
                        {!qRecDone&&!qChecking&&(
                          <button
                            onClick={qRecording?(qRevealOn?finishQReveal:stopQRecording):(readRevealSupported()&&q.revealAyahs?.length?startQReveal:startQRecording)}
                            disabled={!qRecording&&!listenGateOpen}
                            style={{padding:"14px",borderRadius:12,border:"none",cursor:(!qRecording&&!listenGateOpen)?"not-allowed":"pointer",
                              opacity:(!qRecording&&!listenGateOpen)?.45:1,
                              background:qRecording
                                ?`linear-gradient(135deg,${FAIL},#b91c1c)`
                                :`linear-gradient(135deg,${G2},${G3})`,
                              color:W,fontWeight:900,fontSize:14,fontFamily:"inherit",
                              display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
                            {qRecording
                              ?<><MicOff size={16}/> Stop — {Math.floor(qRecSecs/60).toString().padStart(2,"0")}:{(qRecSecs%60).toString().padStart(2,"0")}</>
                              :<><Mic size={16}/> {listenGateOpen?(readRevealSupported()&&q.revealAyahs?.length?"Start Read & Reveal":"Start Recording Answer"):"Wait for the reciter…"}</>}
                          </button>
                        )}
                        {qRecDone&&qRecResult&&(
                          <div style={{padding:"12px",borderRadius:12,
                            background:qRecResult.score>=60?"#F0FDF4":"#FEF2F2",
                            border:`1px solid ${qRecResult.score>=60?"#BBF7D0":"#FECACA"}`}}>
                            <p style={{margin:"0 0 5px",fontWeight:800,fontSize:13,
                              color:qRecResult.score>=60?PASS:FAIL}}>
                              {qRecResult.score>=60?"✓ Good recitation!":"✗ Needs more practice"}
                              {" "}— {qRecResult.score}% match
                            </p>
                            {/* Do not expose raw speech-to-text transcription in the test result. */}
                            {qRecResult.score<60&&(
                              <p style={{...arQuran(19,2.2),margin:"8px 0 0",paddingTop:8,borderTop:"1px dashed #FECACA",color:G2}}>
                                {q.correctText}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {(()=>{
                const q=questions[qIdx];
                const isRecQ=isRecType(q);
                const isListenQ=isListenType(q);
                const canNext = isRecQ ? qRecDone : isListenQ ? (answers[qIdx]!==null) : answers[qIdx]!==null;
                const skipAllowed = isRecQ && !qRecDone; // allow skip for record q
                return(
                  <div style={{display:"flex",gap:8}}>
                    {skipAllowed&&(
                      <button onClick={()=>{skippedQRef.current.add(qIdx);const i=qIdx;setAnswers(prev=>{const a=[...prev];a[i]=1;return a;});setTimeout(()=>nextQRef.current(),50);}}
                        style={{flex:"0 0 auto",padding:"12px 14px",borderRadius:14,border:`1.5px solid ${BRD}`,
                          cursor:"pointer",background:W,color:"#9CA3AF",fontWeight:700,fontSize:12,fontFamily:"inherit"}}>
                        Skip
                      </button>
                    )}
                    <button onClick={nextQ} disabled={!canNext}
                      style={{flex:1,padding:"14px",borderRadius:14,border:"none",cursor:canNext?"pointer":"not-allowed",
                        background:canNext?`linear-gradient(135deg,${G2},${G3})`:"#D1D5DB",
                        color:W,fontWeight:900,fontSize:14,fontFamily:"inherit",transition:"background .2s"}}>
                      {qIdx<questions.length-1?"Next Question →":"Finish Test"}
                    </button>
                  </div>
                );
              })()}
            </div>
          </>
        ):(
          /* No questions — submit directly */
          <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",
            justifyContent:"center",padding:32,gap:16}}>
            <CheckCircle2 size={40} color={PASS}/>
            <p style={{fontWeight:800,fontSize:15,color:G1,margin:0}}>Not enough verses for MCQ</p>
            <p style={{fontSize:12,color:"#9CA3AF",margin:0,textAlign:"center"}}>
              Pages too short to generate questions — submitting your session now.
            </p>
            <button onClick={()=>submitSession(100, null, null)}
              style={{padding:"14px 32px",borderRadius:14,border:"none",cursor:"pointer",
                background:`linear-gradient(135deg,${G2},${G3})`,color:W,fontWeight:900,fontSize:14,fontFamily:"inherit"}}>
              Submit Session ✓
            </button>
          </div>
        )
      )}

      {/* ══ TEST RESULT ══ */}
      {phase==="test_result"&&testScore!==null&&(
        <>
          <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"14px 16px",
            display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
            <p style={{margin:0,fontWeight:800,fontSize:15,color:W,flex:1}}>Test Result</p>
          </div>
          <div style={{flex:1,overflowY:"auto",padding:"20px 16px 28px",
            display:"flex",flexDirection:"column",gap:14,animation:"fadeIn .3s ease"}}>
            <ScoreRing pct={testScore}/>
            <div style={{textAlign:"center",marginBottom:4}}>
              <p style={{margin:0,fontWeight:900,fontSize:18,color:testScore>=TEST_PASS_THRESHOLD?PASS:FAIL}}>
                {testScore>=TEST_PASS_THRESHOLD?"ممتاز! Test Passed!":"يحتاج مراجعة — Below Pass Mark"}
              </p>
              <p style={{margin:"5px 0 0",fontSize:12,color:"#6B7280"}}>
                {testScore>=TEST_PASS_THRESHOLD
                  ?"MashaAllah! Submitting your session…"
                  :`Score below ${TEST_PASS_THRESHOLD}% — review answers and retry`}
              </p>
            </div>

            {/* ── Separate Recitation + Test score breakdown ── */}
            <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,padding:"14px 16px"}}>
              <p style={{margin:"0 0 12px",fontSize:10,fontWeight:800,color:G3,textTransform:"uppercase",letterSpacing:.5}}>Score Breakdown</p>
              {[
                {label:"Recitation Score", sublabel:"How well you recited", value:recitationScore??0, icon:"🎙️"},
                ...(sectionAScore!=null?[{label:"Test — Section A", sublabel:"Today's pages", value:sectionAScore, icon:"🎯"}]:[]),
                ...(sectionBScore!=null?[{label:"Test — Section B", sublabel:"Juz review", value:sectionBScore, icon:"📚"}]:[]),
                {label:"Test Overall", sublabel:"Combined sections", value:testScore, icon:"📊"},
              ].map((s,i)=>{
                const col=s.value>=80?"#16a34a":s.value>=65?"#d97706":"#dc2626";
                return(
                  <div key={i} style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 12px",borderRadius:12,marginBottom:8,background:`${col}08`,border:`1.5px solid ${col}22`}}>
                    <div>
                      <p style={{margin:0,fontWeight:800,fontSize:13,color:G1}}>{s.icon} {s.label}</p>
                      <p style={{margin:0,fontSize:10,color:"#9CA3AF"}}>{s.sublabel}</p>
                    </div>
                    <span style={{fontWeight:900,fontSize:22,color:col}}>{s.value}%</span>
                  </div>
                );
              })}
            </div>

            {/* Proctoring report */}
            {tabSwitchCount>0&&(
              <div style={{padding:"10px 12px",borderRadius:12,background:"#FEF2F2",border:"1.5px solid #FECACA",display:"flex",gap:8,alignItems:"center"}}>
                <AlertCircle size={14} color={FAIL}/>
                <p style={{margin:0,fontSize:12,color:FAIL,fontWeight:600}}>{tabSwitchCount} tab switch{tabSwitchCount!==1?"es":""} detected — flagged for teacher review</p>
              </div>
            )}

            {/* Question breakdown */}
            <div style={{background:W,borderRadius:14,border:`1px solid ${BRD}`,padding:"12px 14px"}}>
              <p style={{margin:"0 0 10px",fontSize:9,fontWeight:800,color:"#9CA3AF",
                textTransform:"uppercase",letterSpacing:.5}}>Question Breakdown</p>
              {questions.map((q,i)=>{
                const ua=answers[i];
                const isRecQBreak=isRecType(q);
                const ok=isRecQBreak ? ua===0 : ua===q.correct;
                return(
                  <div key={q.id} style={{display:"flex",gap:10,padding:"8px 0",
                    borderBottom:i<questions.length-1?"1px solid #F3F4F6":"none"}}>
                    <div style={{width:24,height:24,borderRadius:"50%",flexShrink:0,
                      background:ok?"#DCFCE7":"#FEE2E2",
                      display:"flex",alignItems:"center",justifyContent:"center",
                      fontSize:11,fontWeight:900,color:ok?PASS:FAIL}}>
                      {ok?"✓":"✗"}
                    </div>
                    <div style={{flex:1}}>
                      <p style={{margin:0,fontSize:11,fontWeight:600,color:"#374151"}}>Q{i+1}: {q.promptLabel}</p>
                      {!ok&&(
                        <p style={{margin:"3px 0 0",fontSize:13,color:PASS,direction:"rtl",fontFamily:"'Amiri',serif"}}>
                          ✓ {q.correctText.slice(0,60)}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {testScore>=TEST_PASS_THRESHOLD
              ?(
                submitting
                  ?<div style={{display:"flex",justifyContent:"center",padding:20}}>
                    <Loader2 size={28} color={GOLD} style={{animation:"spin .9s linear infinite"}}/>
                  </div>
                  :saveError
                  ?<div style={{display:"flex",flexDirection:"column",gap:10}}>
                    <div style={{padding:"12px",borderRadius:12,background:"#FEF2F2",
                      border:"1px solid #FECACA",textAlign:"center"}}>
                      <p style={{margin:0,fontSize:12,color:"#B91C1C",fontWeight:700,lineHeight:1.6}}>
                        ⚠️ Your session could not be saved. Please check your connection and try again.
                      </p>
                    </div>
                    <button onClick={()=>submitSession(...lastSubmitArgs.current)}
                      style={{padding:"14px",borderRadius:14,border:"none",cursor:"pointer",
                        background:`linear-gradient(135deg,${AMBER},#b45309)`,color:W,
                        fontWeight:900,fontSize:14,fontFamily:"inherit"}}>
                      🔁 Try saving again
                    </button>
                  </div>
                  :<div style={{padding:"12px",borderRadius:12,background:"#F0FDF4",
                    border:"1px solid #BBF7D0",textAlign:"center"}}>
                    <p style={{margin:0,fontSize:12,color:PASS,fontWeight:700}}>
                      ✅ Submitting your session…
                    </p>
                  </div>
              ):(
                <>
                  <div style={{padding:"12px 14px",borderRadius:12,background:`${GOLD}0d`,border:`1px solid ${GOLD}33`}}>
                    <p style={{margin:0,fontSize:12,color:"#92400E",fontWeight:600,lineHeight:1.6}}>
                      💪 You can do better! Review the correct answers above and take the test again.
                    </p>
                  </div>
                  <button onClick={retryTest}
                    style={{padding:"14px",borderRadius:14,border:"none",cursor:"pointer",
                      background:`linear-gradient(135deg,${AMBER},#b45309)`,color:W,
                      fontWeight:900,fontSize:14,fontFamily:"inherit"}}>
                    🔄 Retry Test
                  </button>
                </>
              )
            }
          </div>
        </>
      )}

      {/* ══ COMPLETE ══ */}
      {phase==="complete"&&(
        <div style={{flex:1,overflowY:"auto",overscrollBehavior:"contain",
          background:`linear-gradient(160deg,${G0} 0%,${G1} 40%,${G2} 100%)`,
          display:"flex",flexDirection:"column",alignItems:"center",
          padding:"32px 20px"}}>
         <div style={{margin:"auto 0",width:"100%",display:"flex",flexDirection:"column",alignItems:"center",gap:20}}>

          {/* Trophy */}
          <div style={{width:100,height:100,borderRadius:"50%",
            background:`${GOLD}1a`,border:`3px solid ${GOLD}`,
            display:"flex",alignItems:"center",justifyContent:"center",
            boxShadow:`0 0 40px ${GOLD}33`}}>
            <Trophy size={44} color={GOLD}/>
          </div>

          <div style={{textAlign:"center"}}>
            <p style={{margin:0,fontWeight:900,fontSize:24,color:W,letterSpacing:-.5}}>
              اليوم مكتمل! 🎉
            </p>
            <p style={{margin:"6px 0 0",fontSize:14,color:"rgba(255,255,255,.6)"}}>
              Today's Hifdh session is complete — JazakAllahu khairan!
            </p>
          </div>

          {/* ── Separate Recitation + Test scores ── */}
          <div style={{width:"100%",maxWidth:360,display:"flex",flexDirection:"column",gap:10}}>
            <p style={{margin:0,fontSize:10,fontWeight:800,color:`${GOLD}99`,textTransform:"uppercase",letterSpacing:.6,textAlign:"center"}}>Your Results</p>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              {[
                {label:"Recitation",value:`${recitationScore??0}%`},
                {label:"Test",value:`${testScore??0}%`},
              ].map(s=>{
                const v=parseInt(s.value);
                const col=v>=80?"#86EFAC":v>=65?GOLD:"#FCA5A5";
                return(
                  <div key={s.label} style={{background:"rgba(255,255,255,.08)",borderRadius:14,padding:"14px 8px",textAlign:"center",border:"1px solid rgba(255,255,255,.1)"}}>
                    <p style={{margin:0,fontWeight:900,fontSize:24,color:col}}>{s.value}</p>
                    <p style={{margin:"3px 0 0",fontSize:9,fontWeight:700,color:"rgba(255,255,255,.4)",textTransform:"uppercase"}}>{s.label}</p>
                  </div>
                );
              })}
            </div>
            <div style={{background:"rgba(255,255,255,.08)",borderRadius:16,padding:"14px",textAlign:"center",border:`1px solid ${GOLD}33`}}>
              <p style={{margin:0,fontWeight:900,fontSize:28,color:finalScore>=80?"#86EFAC":finalScore>=65?GOLD:"#FCA5A5"}}>{finalScore}%</p>
              <p style={{margin:"3px 0 0",fontSize:10,fontWeight:700,color:"rgba(255,255,255,.4)",textTransform:"uppercase"}}>Final Combined Score</p>
            </div>
            <div style={{background:"rgba(255,255,255,.06)",borderRadius:12,padding:"10px",textAlign:"center"}}>
              <p style={{margin:0,fontWeight:800,fontSize:13,color:"rgba(255,255,255,.5)"}}>
                Pages Done: <span style={{color:GOLD}}>{todayPages.length}</span>
                {" · "}Duration: <span style={{color:"#93C5FD"}}>{fmtSecs(finalDur ?? completeDurRef.current ?? (completeDurRef.current = Math.round((Date.now()-sessionStart.current)/1000)))}</span>
              </p>
            </div>
          </div>

          {/* Hadith */}
          <div style={{width:"100%",maxWidth:360,background:"rgba(255,255,255,.06)",borderRadius:18,
            padding:"18px 16px",border:`1px solid ${GOLD}33`,textAlign:"center"}}>
            <p style={{margin:"0 0 10px",fontFamily:"'Amiri',serif",fontSize:16,color:GOLD,
              direction:"rtl",lineHeight:2.2}}>{hadith.ar}</p>
            <p style={{margin:"0 0 5px",fontSize:12,color:"rgba(255,255,255,.6)",fontStyle:"italic",
              lineHeight:1.6}}>{hadith.en}</p>
            <p style={{margin:0,fontSize:10,color:`${GOLD}88`,fontWeight:700}}>— {hadith.ref}</p>
          </div>

          <div style={{width:"100%",maxWidth:360,padding:"11px 16px",borderRadius:12,
            background:"rgba(255,255,255,.07)",border:"1px solid rgba(255,255,255,.1)",textAlign:"center"}}>
            <p style={{margin:0,fontSize:12,color:"rgba(255,255,255,.55)"}}>
              📨 Your teacher has been notified. Come back tomorrow for the next page, biiznillah!
            </p>
          </div>

          <button onClick={()=>onClose(true)}
            style={{width:"100%",maxWidth:360,padding:"14px",borderRadius:14,
              border:`2px solid ${GOLD}`,background:"transparent",color:GOLD,
              fontWeight:900,fontSize:14,cursor:"pointer",fontFamily:"inherit"}}>
            Return to Dashboard
          </button>
         </div>
        </div>
      )}
    </div>
  );
}

/* ── AudioPlayerWidget ──────────────────────────────────────────── */
// Shares the same AudioContext-decode approach as FullAudioPlayer.
// HTMLAudioElement is never used — AudioContext always routes to speaker on Android.
function AudioPlayerWidget({url,label="Recitation Recording"}:{url:string;label?:string}) {
  const ctxRef       = useRef<AudioContext|null>(null);
  const sourceRef    = useRef<AudioBufferSourceNode|null>(null);
  const bufferRef    = useRef<AudioBuffer|null>(null);
  const gainRef      = useRef(1);   // voice booster (plain gain, no compressor)
  const startedAtRef = useRef<number>(0);
  const offsetRef    = useRef<number>(0);
  const rafRef       = useRef<number|null>(null);

  const [playing,  setPlaying]  = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [curTime,  setCurTime]  = useState(0);
  const [loaded,   setLoaded]   = useState(false);
  const [error,    setError]    = useState(false);
  const [speed,    setSpeed]    = useState(1);

  const getCtx=()=>{
    if(!ctxRef.current||ctxRef.current.state==="closed"){
      const AC=(window as any).AudioContext||(window as any).webkitAudioContext;
      ctxRef.current=new AC();
    }
    return ctxRef.current;
  };
  const stopRAF=useCallback(()=>{
    if(rafRef.current){cancelAnimationFrame(rafRef.current);rafRef.current=null;}
  },[]);
  const stopSource=useCallback(()=>{
    if(sourceRef.current){try{sourceRef.current.stop();}catch{}sourceRef.current.disconnect();sourceRef.current=null;}
  },[]);
  const startRAF=useCallback((ctx:AudioContext,buf:AudioBuffer,spd:number)=>{
    const tick=()=>{
      const elapsed=(ctx.currentTime-startedAtRef.current)*spd;
      const cur=Math.min(offsetRef.current+elapsed,buf.duration);
      setCurTime(cur); setProgress(buf.duration>0?cur/buf.duration:0);
      if(cur<buf.duration){rafRef.current=requestAnimationFrame(tick);}
      else{setPlaying(false);setCurTime(0);setProgress(0);offsetRef.current=0;stopRAF();}
    };
    rafRef.current=requestAnimationFrame(tick);
  },[stopRAF]);

  useEffect(()=>{
    setLoaded(false);setError(false);setPlaying(false);
    setProgress(0);setCurTime(0);setDuration(0);
    stopRAF();stopSource();offsetRef.current=0;bufferRef.current=null;
    if(!url) return;
    let cancelled=false;
    (async()=>{
      try{
        let ab: ArrayBuffer;
        if (url.startsWith("blob:")) {
          try {
            const resp=await fetch(url);
            if(!resp.ok) throw new Error(`HTTP ${resp.status}`);
            ab=await resp.arrayBuffer();
          } catch(blobErr) {
            if(!cancelled){console.warn("AudioPlayerWidget: blob URL stale (page refreshed?):",blobErr);setError(true);}
            return;
          }
        } else {
          const resp=await fetch(url);
          if(!resp.ok) throw new Error(`HTTP ${resp.status}`);
          ab=await resp.arrayBuffer();
        }
        if(cancelled) return;
        const decoded=await decodeForPlayback(ab);
        if(cancelled) return;
        bufferRef.current=decoded; gainRef.current=playbackGainFor(decoded);
        setDuration(decoded.duration);setLoaded(true);
      }catch(e){if(!cancelled){console.warn("AudioPlayerWidget decode error:",e);setError(true);}}
    })();
    return()=>{cancelled=true;};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[url]);

  useEffect(()=>()=>{stopRAF();stopSource();ctxRef.current?.close().catch(()=>{});},[]);// eslint-disable-line

  const toggle=async()=>{
    const buffer=bufferRef.current; if(!buffer) return;
    if(playing){
      const ctx=getCtx();
      const elapsed=(ctx.currentTime-startedAtRef.current)*speed;
      offsetRef.current=Math.min(offsetRef.current+elapsed,buffer.duration);
      stopSource();stopRAF();setPlaying(false);
    }else{
      stopSource();
      const ctx=await freshPlaybackContext(ctxRef.current);
      ctxRef.current=ctx;
      if(offsetRef.current>=buffer.duration-0.05) offsetRef.current=0;
      const src=ctx.createBufferSource();
      src.buffer=buffer; src.playbackRate.value=speed; { const g=ctx.createGain(); g.gain.value=gainRef.current; src.connect(g); g.connect(ctx.destination); }
      src.onended=()=>{if(sourceRef.current===src){stopRAF();setPlaying(false);setCurTime(0);setProgress(0);offsetRef.current=0;sourceRef.current=null;}};
      src.start(0,offsetRef.current);
      sourceRef.current=src; startedAtRef.current=ctx.currentTime;
      setPlaying(true); startRAF(ctx,buffer,speed);
    }
  };
  const skip=(secs:number)=>{
    const buffer=bufferRef.current; if(!buffer) return;
    const ctx=getCtx();
    if(playing){
      const elapsed=(ctx.currentTime-startedAtRef.current)*speed;
      offsetRef.current=Math.max(0,Math.min(buffer.duration,offsetRef.current+elapsed+secs));
      stopSource();stopRAF();setPlaying(false);
      setTimeout(()=>toggle(),0);
    }else{
      offsetRef.current=Math.max(0,Math.min(buffer.duration,offsetRef.current+secs));
      setCurTime(offsetRef.current);
      setProgress(buffer.duration>0?offsetRef.current/buffer.duration:0);
    }
  };
  const seek=(e:React.MouseEvent<HTMLDivElement>|React.TouchEvent<HTMLDivElement>)=>{
    const buffer=bufferRef.current; if(!buffer) return;
    const rect=(e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const cx="touches" in e?e.touches[0].clientX:e.clientX;
    const frac=Math.max(0,Math.min(1,(cx-rect.left)/rect.width));
    offsetRef.current=frac*buffer.duration;
    setCurTime(offsetRef.current);setProgress(frac);
    if(playing){stopSource();stopRAF();setPlaying(false);setTimeout(()=>toggle(),0);}
  };
  const cycleSpeed=()=>{
    const speeds=[0.75,1,1.25,1.5];
    const next=speeds[(speeds.indexOf(speed)+1)%speeds.length];
    setSpeed(next); if(sourceRef.current) sourceRef.current.playbackRate.value=next;
  };
  const fmt=(s:number)=>(!isFinite(s)||isNaN(s))?"0:00":`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,"0")}`;

  return(
    <div style={{background:`linear-gradient(135deg,${G1}08,${G2}14)`,
      border:`1.5px solid ${GOLD}55`,borderRadius:16,padding:"14px 16px"}}>
      <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10}}>
        <div style={{width:36,height:36,borderRadius:"50%",
          background:`linear-gradient(135deg,${G2},${G3})`,
          display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
          <Mic size={15} color={GOLD}/>
        </div>
        <div style={{flex:1,minWidth:0}}>
          <p style={{margin:0,fontWeight:800,fontSize:12,color:G1,
            overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{label}</p>
          <p style={{margin:0,fontSize:10,color:"#9CA3AF"}}>
            {error?"⚠ Recording unavailable (page refreshed)":loaded?`${fmt(duration)} · ${speed}×`:"Loading…"}
          </p>
        </div>
        <button onClick={cycleSpeed} style={{padding:"3px 8px",borderRadius:20,
          border:`1.5px solid ${GOLD}88`,background:"transparent",color:GOLD,
          fontSize:10,fontWeight:800,cursor:"pointer",fontFamily:"inherit",flexShrink:0}}>
          {speed}×
        </button>
      </div>

      {/* Controls */}
      <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:16,marginBottom:10}}>
        <button onClick={()=>skip(-15)} style={{background:"none",border:"none",cursor:"pointer",
          padding:4,display:"flex",flexDirection:"column",alignItems:"center",gap:1}}>
          <SkipBack size={18} color={G2}/>
          <span style={{fontSize:7,color:"#9CA3AF",fontWeight:700}}>15s</span>
        </button>
        <button onClick={toggle} style={{width:46,height:46,borderRadius:"50%",border:"none",
          cursor:"pointer",background:`linear-gradient(135deg,${GOLD},${GOLD_L})`,
          display:"flex",alignItems:"center",justifyContent:"center",
          boxShadow:`0 3px 12px ${GOLD}55`,flexShrink:0}}>
          {playing
            ?<span style={{display:"flex",gap:3}}>
               <span style={{width:4,height:14,background:"#1C3A2F",borderRadius:2}}/>
               <span style={{width:4,height:14,background:"#1C3A2F",borderRadius:2}}/>
             </span>
            :<Play size={16} color="#1C3A2F" style={{marginLeft:2}}/>}
        </button>
        <button onClick={()=>skip(15)} style={{background:"none",border:"none",cursor:"pointer",
          padding:4,display:"flex",flexDirection:"column",alignItems:"center",gap:1}}>
          <SkipForward size={18} color={G2}/>
          <span style={{fontSize:7,color:"#9CA3AF",fontWeight:700}}>15s</span>
        </button>
      </div>

      {/* Seek bar */}
      <div onClick={seek} onTouchStart={seek}
        style={{height:6,borderRadius:3,background:"#E5E7EB",
          cursor:"pointer",overflow:"hidden",marginBottom:4}}>
        <div style={{height:"100%",borderRadius:3,
          background:`linear-gradient(to right,${GOLD},${GOLD_L})`,
          width:`${progress*100}%`,transition:"width 0.05s linear"}}/>
      </div>
      <div style={{display:"flex",justifyContent:"space-between",
        fontSize:9,color:"#9CA3AF",fontWeight:600}}>
        <span>{fmt(curTime)}</span>
        <span>{loaded?fmt(duration):"--:--"}</span>
      </div>
    </div>
  );
}

/* ── DayDetailModal ─────────────────────────────────────────────── */
function DayDetailModal({day,totalPagesInProg,pagesReadSoFar,onClose}:{
  day:ProgramDay; totalPagesInProg:number; pagesReadSoFar:number; onClose:()=>void;
}) {
  const log=day.log;
  const sd=log?.session_data;
  const pageResults:PageResult[]=sd?.page_results??[];
  const [audioUrl,setAudioUrl]=useState<string|null>(sd?.audio_url??null);
  useEffect(()=>{
    let cancelled=false;
    resolveHifdhSessionAudio(sd).then(u=>{ if(!cancelled) setAudioUrl(u); });
    return ()=>{ cancelled=true; };
  },[sd?.audio_path,sd?.audio_url]);
  const pagesLeft=Math.max(0,totalPagesInProg-pagesReadSoFar);

  return(
    <div onClick={onClose} style={{position:"fixed",inset:0,zIndex:500,
      background:"rgba(0,0,0,.6)",backdropFilter:"blur(6px)",
      display:"flex",alignItems:"flex-end",justifyContent:"center",
      fontFamily:"'Cairo',sans-serif"}}>
      <div onClick={e=>e.stopPropagation()} style={{width:"100%",maxWidth:560,
        background:WARM,borderRadius:"24px 24px 0 0",
        maxHeight:"88dvh",overflowY:"auto",
        boxShadow:"0 -8px 48px rgba(0,0,0,.35)",
        animation:"slideUp .25s ease"}}>

        {/* Handle */}
        <div style={{display:"flex",justifyContent:"center",padding:"10px 0 0"}}>
          <div style={{width:40,height:4,borderRadius:2,background:"#D1D5DB"}}/>
        </div>

        {/* Header */}
        <div style={{
          background:(day.status==="done"||log?.session_data?.teacher_override)
            ?"linear-gradient(135deg,#14532d,#166534)"
            :"linear-gradient(135deg,#7f1d1d,#991b1b)",
          margin:"10px 12px",borderRadius:18,padding:"16px"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
            <div>
              <p style={{margin:0,fontSize:10,fontWeight:700,color:"rgba(255,255,255,.5)",
                textTransform:"uppercase",letterSpacing:.5}}>
                Day {day.dayNum} — {fmtDate(day.date)}
              </p>
              <p style={{margin:"3px 0 0",fontWeight:900,fontSize:18,color:W}}>
                {day.status==="done"?"✓ Session Complete":log?.session_data?.teacher_override?"✓ Session Reviewed":"✗ Missed Session"}
              </p>
            </div>
            {(day.status==="done"||log?.session_data?.teacher_override)&&log?.avg_score!=null&&(
              <div style={{width:56,height:56,borderRadius:"50%",
                background:"rgba(255,255,255,.12)",
                border:`2px solid ${scoreColor(log.avg_score)}`,
                display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
                <p style={{margin:0,fontWeight:900,fontSize:16,color:W}}>{log.avg_score}%</p>
                <p style={{margin:0,fontSize:7,color:"rgba(255,255,255,.5)",fontWeight:700}}>SCORE</p>
              </div>
            )}
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
            {[
              {label:"Pages", value:`${day.pages[0]}${day.pages.length>1?`–${day.pages[day.pages.length-1]}`:""}` },
              {label:"Time",  value:fmtSecs(log?.duration_secs)},
              {label:"Recit.",value:(sd as any)?.teacher_override?`${(sd as any).teacher_override.score}%`:sd?.recitation_score!=null?`${sd.recitation_score}%`:"—"},
            ].map(s=>(
              <div key={s.label} style={{background:"rgba(255,255,255,.1)",borderRadius:10,
                padding:"8px",textAlign:"center"}}>
                <p style={{margin:0,fontWeight:900,fontSize:14,color:W}}>{s.value}</p>
                <p style={{margin:0,fontSize:8,fontWeight:700,color:"rgba(255,255,255,.4)",
                  textTransform:"uppercase"}}>{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        <div style={{padding:"0 16px 32px",display:"flex",flexDirection:"column",gap:12}}>
          {/* Teacher override — show as simple feedback note, score already reflected in header */}
          {(sd as any)?.teacher_override?.teacher_feedback&&(
            <div style={{padding:"12px 14px",borderRadius:12,
              background:`${PASS}08`,border:`1px solid ${PASS}30`,
              display:"flex",alignItems:"flex-start",gap:10}}>
              <CheckCircle size={14} color={PASS} style={{flexShrink:0,marginTop:2}}/>
              <div>
                <p style={{margin:"0 0 2px",fontSize:10,fontWeight:700,color:PASS,textTransform:"uppercase",letterSpacing:.4}}>
                  Teacher Feedback
                </p>
                <p style={{margin:0,fontSize:12,color:"#374151",lineHeight:1.6,fontStyle:"italic"}}>
                  "{(sd as any).teacher_override.teacher_feedback}"
                </p>
              </div>
            </div>
          )}

          {/* Pages read / left */}
          <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,padding:"14px 16px"}}>
            <p style={{margin:"0 0 10px",fontSize:10,fontWeight:800,color:G3,
              textTransform:"uppercase",letterSpacing:.5}}>Programme Status</p>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <div style={{padding:"12px",borderRadius:12,
                background:`${PASS}10`,border:`1.5px solid ${PASS}33`,textAlign:"center"}}>
                <p style={{margin:0,fontWeight:900,fontSize:22,color:PASS}}>{pagesReadSoFar}</p>
                <p style={{margin:0,fontSize:9,fontWeight:700,color:"#6B7280",textTransform:"uppercase"}}>Pages Read</p>
              </div>
              <div style={{padding:"12px",borderRadius:12,
                background:`${GOLD}10`,border:`1.5px solid ${GOLD}33`,textAlign:"center"}}>
                <p style={{margin:0,fontWeight:900,fontSize:22,color:AMBER}}>{pagesLeft}</p>
                <p style={{margin:0,fontSize:9,fontWeight:700,color:"#6B7280",textTransform:"uppercase"}}>Pages Left</p>
              </div>
            </div>
          </div>

          {/* Per-page scores */}
          {pageResults.length>0&&(
            <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,padding:"14px 16px"}}>
              <p style={{margin:"0 0 10px",fontSize:10,fontWeight:800,color:G3,
                textTransform:"uppercase",letterSpacing:.5}}>Per-Page Scores</p>
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {pageResults.map((pr,i)=>(
                  <div key={i} style={{display:"flex",alignItems:"center",gap:12,
                    padding:"10px 12px",borderRadius:12,
                    background:`${scoreColor(pr.score)}08`,
                    border:`1.5px solid ${scoreColor(pr.score)}30`}}>
                    <div style={{width:46,height:46,borderRadius:"50%",flexShrink:0,
                      background:`${scoreColor(pr.score)}18`,
                      border:`2.5px solid ${scoreColor(pr.score)}`,
                      display:"flex",alignItems:"center",justifyContent:"center"}}>
                      <span style={{fontWeight:900,fontSize:11,color:scoreColor(pr.score)}}>{pr.score}%</span>
                    </div>
                    <div style={{flex:1}}>
                      <p style={{margin:0,fontWeight:800,fontSize:13,color:G1}}>Page {pr.pageNum}</p>
                      {pr.errorWords&&pr.errorWords.length>0
                        ?<p style={{margin:"2px 0 0",fontSize:10,color:FAIL,fontWeight:600,direction:"rtl"}}>
                           ✗ {pr.errorWords.slice(0,5).join("، ")}
                           {pr.errorWords.length>5?` +${pr.errorWords.length-5} more`:""}
                         </p>
                        :<p style={{margin:"2px 0 0",fontSize:10,color:PASS,fontWeight:600}}>✓ No errors detected</p>
                      }
                    </div>
                    <div style={{padding:"4px 10px",borderRadius:8,fontSize:9,fontWeight:900,
                      textTransform:"uppercase" as const,
                      background:pr.score>=70?`${PASS}18`:pr.score>=50?`${AMBER}18`:`${FAIL}18`,
                      color:scoreColor(pr.score)}}>
                      {pr.score>=70?"Excellent":pr.score>=50?"Good":"Retry"}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Audio player */}
          {audioUrl&&(
            <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,padding:"14px 16px"}}>
              <p style={{margin:"0 0 10px",fontSize:10,fontWeight:800,color:G3,
                textTransform:"uppercase",letterSpacing:.5}}>Recitation Audio</p>
              <AudioPlayerWidget url={audioUrl} label={`Day ${day.dayNum} — Page ${day.pages[0]}`}/>
            </div>
          )}

          {/* Missed explanation — hide if teacher has already reviewed/overridden */}
          {day.status==="missed"&&!(log?.session_data as any)?.teacher_override&&(
            <div style={{padding:"14px 16px",borderRadius:16,
              background:`${FAIL}08`,border:`1.5px solid ${FAIL}30`}}>
              <p style={{margin:"0 0 4px",fontSize:12,fontWeight:800,color:FAIL}}>
                Session was not completed
              </p>
              <p style={{margin:0,fontSize:11,color:"#6B7280",lineHeight:1.6}}>
                No session was recorded for this day. This counts against your streak.
              </p>
            </div>
          )}

          <button onClick={onClose} style={{width:"100%",padding:"14px",borderRadius:14,
            border:`1.5px solid ${BRD}`,background:W,color:G1,fontWeight:800,fontSize:14,
            cursor:"pointer",fontFamily:"inherit"}}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   MAIN PAGE
═══════════════════════════════════════════════════════════════════*/
type DailyBoot = { uid: string; name: string; assignments: Assignment[]; logs: DailyLog[]; full?: boolean };
let DAILY_BOOT_CACHE: DailyBoot | null = null;
let DAILY_BOOT_INFLIGHT: Promise<DailyBoot | null> | null = null;

// Light log columns for the first paint: session_data is big (every ayah of every page), so only the small
// fields the Today/Schedule screens need are read from it. Today's own log is fetched in full separately.
const SLIM_LOG_COLS =
  "id,log_date,completed,assignment_id,avg_score,pages_revised,duration_secs,acknowledged_at," +
  "x_rs:session_data->recitation_score,x_ts:session_data->test_score,x_to:session_data->teacher_override," +
  "x_ap:session_data->audio_path,x_au:session_data->audio_url,x_pd:session_data->pages_done";
const unslimLog = (r: any): DailyLog => {
  const { x_rs, x_ts, x_to, x_ap, x_au, x_pd, ...rest } = r;
  const sd: any = {};
  if (x_rs != null) sd.recitation_score = x_rs;
  if (x_ts != null) sd.test_score = x_ts;
  if (x_to != null) sd.teacher_override = x_to;
  if (x_ap != null) sd.audio_path = x_ap;
  if (x_au != null) sd.audio_url = x_au;
  if (x_pd != null) sd.pages_done = x_pd;
  return { ...rest, session_data: Object.keys(sd).length ? sd : undefined } as DailyLog;
};

/** Fetches assignments + logs and fills DAILY_BOOT_CACHE. Safe to call many times (shared in-flight request).
 *  HifdhProgramHome calls this in the background as soon as it opens, so the first tap is instant. */
export function warmDailyBoot(): Promise<DailyBoot | null> {
  if (DAILY_BOOT_INFLIGHT) return DAILY_BOOT_INFLIGHT;
  const run = (async (): Promise<DailyBoot | null> => {
    const { data: sess } = await supabase.auth.getSession();
    let uid = sess?.session?.user?.id ?? null;
    if (!uid) { const { data } = await supabase.auth.getUser(); uid = data?.user?.id ?? null; }
    if (!uid) return null;
    const day = todayISO();
    const db = supabase as any;
    // One-time migration of self-assigned portions created by the previous local-only version.
    const legacyKey = `hifdh_self_assignments_${uid}`;
    try {
      const legacy = JSON.parse(localStorage.getItem(legacyKey) || "[]") as any[];
      let allMigrated = true;
      for (const old of legacy) {
        const { error } = await db.from("hifdh_daily_assignments").insert({
          student_id: uid, assigned_by: uid, mode: old.mode || "juz",
          selected_items: old.selected_items || [1], daily_pages: old.daily_pages || 1,
          reciter_id: "Alafasy_128kbps", active: true,
          starts_on: old.program_start || old.starts_on || day,
          notes: old.notes || JSON.stringify({ selfAssigned: true }),
          weekend_off: false, rest_days: [], teacher_locked: false,
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        });
        if (error) { allMigrated = false; console.warn("[HifdhDaily] legacy assignment migration failed", error); }
      }
      if (allMigrated && legacy.length) localStorage.removeItem(legacyKey);
    } catch (e) { console.warn("[HifdhDaily] legacy assignment migration error", e); }
    const [{ data: asgnAll }, { data: slim }, { data: todayFull }] = await Promise.all([
      db.from("hifdh_daily_assignments").select("*").eq("student_id", uid).eq("active", true).order("created_at", { ascending: true }),
      db.from("hifdh_daily_logs").select(SLIM_LOG_COLS).eq("student_id", uid).order("log_date", { ascending: false }).limit(60),
      db.from("hifdh_daily_logs").select("*").eq("student_id", uid).eq("log_date", day),
    ]);
    const enrichedAll: Assignment[] = ((asgnAll as any[]) ?? []).map((asgn: any) => {
      let extra: any = {};
      try { extra = JSON.parse(asgn.notes || "{}"); } catch {}
      return {
        ...asgn,
        program_start: extra.programStart ?? asgn.program_start ?? asgn.starts_on,
        program_days:  extra.programDays  ?? asgn.program_days,
        days_off:      extra.daysOff      ?? asgn.days_off ?? [],
      } as Assignment;
    });
    const fullToday = (todayFull ?? []) as DailyLog[];
    const fullIds = new Set(fullToday.map(l => l.id));
    const logs = [...fullToday, ...((slim ?? []) as any[]).filter(r => !fullIds.has(r.id)).map(unslimLog)]
      .sort((a, b) => b.log_date.localeCompare(a.log_date));
    const prevName = DAILY_BOOT_CACHE?.uid === uid ? DAILY_BOOT_CACHE.name : "";
    DAILY_BOOT_CACHE = { uid, name: prevName, assignments: enrichedAll, logs, full: false };
    return DAILY_BOOT_CACHE;
  })().catch(() => null).finally(() => { DAILY_BOOT_INFLIGHT = null; });
  DAILY_BOOT_INFLIGHT = run;
  return run;
}

export default function HifdhDailyRevisionPage({ embedded = false }: { embedded?: boolean } = {}) {
  const navigate = useNavigate();
  const [loading,      setLoading]      = useState(true);
  const [userId,       setUserId]       = useState<string|null>(null);
  const [studentName,  setStudentName]  = useState("Student");
  // Multi-assignment support: all active assignments
  const [assignments,  setAssignments]  = useState<Assignment[]>([]);
  const [activeAssignIdx, setActiveAssignIdx] = useState(0);
  const [allLogs,      setAllLogs]      = useState<DailyLog[]>([]); // unfiltered — all assignments
  const [logs,         setLogs]         = useState<DailyLog[]>([]);
  const [todayLog,     setTodayLog]     = useState<DailyLog|null>(null);
  const [tab,          setTab]          = useState<MainTab>("today");
  const [showSession,  setShowSession]  = useState(false);
  const [selfAssignOpen, setSelfAssignOpen] = useState(false);
  const [selfEditingId, setSelfEditingId] = useState<string|null>(null);
  const [selfSegments, setSelfSegments] = useState<Segment[]>([]);
  const [selfDailyPages, setSelfDailyPages] = useState<number>(1);
  const [segmentKind, setSegmentKind] = useState<"surah"|"juz"|"hizb"|"pages"|"verses">("surah");
  const [verseSurah, setVerseSurah] = useState(1);
  const [verseFrom, setVerseFrom] = useState(1);
  const [verseTo, setVerseTo] = useState(7);
  const [segmentValue, setSegmentValue] = useState(1);
  const [segmentValueText, setSegmentValueText] = useState("1");
  const [segmentFrom, setSegmentFrom] = useState(1);
  const [segmentTo, setSegmentTo] = useState(1);
  const [historyOpen,  setHistoryOpen]  = useState<string|null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [selectedDay,  setSelectedDay]  = useState<ProgramDay|null>(null);
  const [overrideNotif, setOverrideNotif] = useState<{score:number;feedback:string;teacher:string}|null>(null);
  const today = todayISO();

  // Derived: current active assignment (the one student is viewing/doing session for)
  const assignment = assignments[activeAssignIdx] ?? (selfAssignOpen
    ? ({ id:"self-draft", student_id:userId||"", mode:"juz", selected_items:[1], daily_pages:1,
         program_start:today, starts_on:today, program_days:1, notes:"" } as Assignment)
    : null);

  /* ── Load data ──
     • getSession() reads the signed-in user from the device (getUser() made a network round-trip to the auth server first).
     • The last result is kept in memory, so re-opening this screen paints instantly and refreshes quietly behind it. */
  useEffect(()=>{
    let alive = true;
    const apply = (c: DailyBoot) => {
      setUserId(c.uid);
      if(c.name) setStudentName(c.name);
      setAssignments(c.assignments);
      setActiveAssignIdx(0);
      setAllLogs(c.logs);
      setLoading(false);
    };
    (async()=>{
      // 1) Paint from memory if the home screen (or an earlier visit) already loaded everything.
      let boot: DailyBoot | null = DAILY_BOOT_CACHE;
      if(boot){ apply(boot); }
      // 2) Otherwise wait for the shared request (usually already running from the home screen).
      const fresh = await warmDailyBoot();
      if(!alive) return;
      if(!fresh && !boot){ setLoading(false); return; }
      if(fresh){ boot = fresh; apply(fresh); }
      if(!boot) return;
      const uid = boot.uid;

      // 3) Name is cosmetic — never block the screen on it.
      if(!boot.name){
        (supabase as any).from("profiles").select("full_name").eq("user_id",uid).maybeSingle().then(({data}:any)=>{
          const n = data?.full_name;
          if(!n) return;
          if(DAILY_BOOT_CACHE?.uid === uid) DAILY_BOOT_CACHE = { ...DAILY_BOOT_CACHE, name: n };
          if(alive) setStudentName(n);
        });
      }

      // 4) Fill in the heavy history (page results, errors) quietly after the screen is already usable.
      if(!boot.full){
        const { data: lgs } = await (supabase as any).from("hifdh_daily_logs")
          .select("*").eq("student_id",uid).order("log_date",{ascending:false}).limit(60);
        if(!alive || !lgs) return;
        if(DAILY_BOOT_CACHE?.uid === uid && DAILY_BOOT_CACHE.full) return; // a session just refreshed the logs
        DAILY_BOOT_CACHE = { ...(DAILY_BOOT_CACHE as DailyBoot), uid, logs: lgs as DailyLog[], full: true };
        setAllLogs(lgs as DailyLog[]);
      }
    })().catch(()=>{ if(alive) setLoading(false); });
    return ()=>{ alive = false; };
  },[today]);

  // ── Re-filter logs whenever the active programme tab changes or new logs arrive ──
  useEffect(()=>{
    if(assignments.length === 0) return;
    const activeId = assignments[activeAssignIdx]?.id ?? null;
    const filtered = activeId
      ? allLogs.filter(l => l.assignment_id === activeId)
      : allLogs;
    setLogs(filtered);
    const todLog = filtered.find(l => l.log_date === today) ?? null;
    setTodayLog(todLog);
    setOverrideNotif(null);
    if(todLog?.session_data?.teacher_override && !todLog.acknowledged_at){
      const ov = todLog.session_data.teacher_override;
      setOverrideNotif({score:ov.score, feedback:ov.teacher_feedback||"", teacher:ov.reviewed_by||"Teacher"});
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[activeAssignIdx, allLogs, assignments]);

  const addSelfSegment = () => {
    if (segmentKind === "pages") {
      setSelfSegments(prev => [...prev, { t:"pages", from:Math.max(1,Math.min(604,Math.min(segmentFrom,segmentTo))), to:Math.max(1,Math.min(604,Math.max(segmentFrom,segmentTo))) }]);
      return;
    }
    if (segmentKind === "verses") {
      setSelfSegments(prev => [...prev, { t:"verses", surah:verseSurah, from:Math.min(verseFrom,verseTo), to:Math.max(verseFrom,verseTo) }]);
      return;
    }
    const max = segmentKind === "surah" ? 114 : segmentKind === "hizb" ? 60 : 30;
    const match = segmentValueText.trim().match(/^(\\d+)\\s*(?:-|–|—)\\s*(\\d+)$/);
    const single = segmentValueText.trim().match(/^\\d+$/);
    if (!match && !single) { setSelfAssignError("Enter a number or a range, for example 2-5."); return; }
    const first = Math.max(1, Math.min(max, Number(match ? match[1] : segmentValueText)));
    const last = Math.max(1, Math.min(max, Number(match ? match[2] : segmentValueText)));
    const from = Math.min(first, last), to = Math.max(first, last);
    const additions: Segment[] = Array.from({length:to-from+1},(_,i)=>({t:segmentKind,n:from+i} as Segment));
    setSelfSegments(prev => [...prev, ...additions]);
    setSelfAssignError("");
  };
  const [selfAssignSaving, setSelfAssignSaving] = useState(false);
  const [selfAssignError, setSelfAssignError] = useState("");
  const saveSelfAssignment = async () => {
    if (!userId || !selfSegments.length || selfAssignSaving) return;
    const pages = segmentsToPages(selfSegments);
    if (!pages.length) return;
    const legacy = legacyFieldsFromSegments(selfSegments);
    const notes = withSegments(JSON.stringify({
      selfAssigned:true, programStart:today, programDays:Math.max(1,Math.ceil(pages.length/selfDailyPages)), daysOff:[],
    }), selfSegments);
    setSelfAssignSaving(true); setSelfAssignError("");
    try {
      const payload = {...legacy,daily_pages:selfDailyPages,notes,program_days:Math.max(1,Math.ceil(pages.length/selfDailyPages)),program_start_date:today,updated_at:new Date().toISOString()};
      const query=(supabase as any).from("hifdh_daily_assignments");
      const result=selfEditingId ? await query.update(payload).eq("id",selfEditingId).eq("student_id",userId).select("*").single() : await query.insert({student_id:userId,assigned_by:userId,...payload,reciter_id:"Alafasy_128kbps",active:true,starts_on:today,weekend_off:false,rest_days:[],teacher_locked:false,auto_progress:true}).select("*").single();
      const {data,error}=result;
      if(error) throw error;
      let extra:any = {}; try { extra = JSON.parse(data.notes || "{}"); } catch {}
      const item: Assignment = {
        ...data, program_start:extra.programStart || data.starts_on,
        program_days:extra.programDays || data.program_days,
        days_off:extra.daysOff || [],
      } as Assignment;
      setAssignments(prev=>selfEditingId?prev.map(a=>a.id===selfEditingId?item:a):[...prev,item]);
      if(!selfEditingId) setActiveAssignIdx(assignments.length);
      else setActiveAssignIdx(Math.max(0,assignments.findIndex(a=>a.id===selfEditingId)));
      if (DAILY_BOOT_CACHE?.uid===userId) DAILY_BOOT_CACHE = {
        ...DAILY_BOOT_CACHE, assignments:[...DAILY_BOOT_CACHE.assignments,item],
      };
      setSelfSegments([]); setSelfEditingId(null); setSelfDailyPages(1); setSelfAssignOpen(false); setTab("today");
    } catch (e:any) {
      setSelfAssignError(e?.message || "Could not save your revision portion. Please try again.");
    } finally { setSelfAssignSaving(false); }
  };

  const openEditSelfAssignment=(a:Assignment)=>{setSelfEditingId(a.id);setSelfSegments(parseSegments(a.notes));setSelfDailyPages(Math.max(0.5,Number(a.daily_pages)||1));setSelfAssignError("");setSelfAssignOpen(true);};
  const deleteSelfAssignment=async(a:Assignment)=>{if(!userId||!window.confirm("Delete this revision portion? Its saved revision history will remain."))return;const {error}=await (supabase as any).from("hifdh_daily_assignments").delete().eq("id",a.id).eq("student_id",userId);if(error){setSelfAssignError(error.message||"Could not delete this portion.");return;}setAssignments(prev=>prev.filter(x=>x.id!==a.id));if(DAILY_BOOT_CACHE?.uid===userId)DAILY_BOOT_CACHE={...DAILY_BOOT_CACHE,assignments:DAILY_BOOT_CACHE.assignments.filter(x=>x.id!==a.id)};setActiveAssignIdx(i=>Math.max(0,Math.min(i,assignments.length-2)));};

  const dismissOverride = useCallback(async()=>{
    setOverrideNotif(null);
    if(!todayLog) return;
    try { await (supabase as any).from("hifdh_daily_logs").update({acknowledged_at:new Date().toISOString()}).eq("id",todayLog.id); } catch {}
  },[todayLog]);

  /* ── Derived ── */
  const todayPages   = assignment ? getTodayPages(assignment)        : [];
  const cycleInfo    = assignment ? getTodayCycleInfo(assignment)     : null;
  // Warm today's printed Mushaf pages (verse data + page font) the moment the session is known, so the recitation screen
  // opens fully drawn when Start is tapped instead of showing a spinner while they download.
  const pagesWarmKey = todayPages.join(",");
  useEffect(() => {
    if (!pagesWarmKey) return;
    pagesWarmKey.split(",").map(Number).filter(Boolean).slice(0, 12).forEach(prefetchGlyphPage);
  }, [pagesWarmKey]);
  const programDays  = assignment ? buildProgramDays(assignment,logs,today) : [];
  const doneDays     = programDays.filter(d=>d.status==="done");
  const missedDays   = programDays.filter(d=>d.status==="missed");
  const totalDays    = assignment?.program_days ?? 0;
  const completedLogDates = new Set(logs.filter(l => l.completed || l.session_data?.teacher_override).map(l => l.log_date));
  const doneCount = new Set([...doneDays.map(d => d.date), ...completedLogDates]).size;
  const pct          = totalDays>0 ? Math.min(100, Math.round((doneCount/totalDays)*100)) : 0;

  // Streak counts calendar days across all of the student's revision programmes.
  const completedDates = new Set(allLogs.filter(l=>l.completed).map(l=>l.log_date));
  let streak = 0;
  const streakCursor = new Date(today + "T00:00:00");
  if (!completedDates.has(today)) streakCursor.setDate(streakCursor.getDate()-1);
  while (completedDates.has(streakCursor.toISOString().split("T")[0])) {
    streak++;
    streakCursor.setDate(streakCursor.getDate()-1);
  }

  const avgScore = logs.filter(l=>l.avg_score!==null).length>0
    ? Math.round(logs.filter(l=>l.avg_score!==null).reduce((s,l)=>s+(l.avg_score??0),0)/logs.filter(l=>l.avg_score!==null).length)
    : null;

  const todayDone  = !!todayLog?.completed;
  const startDate  = assignment ? getStartDate(assignment) : null;
  const dayOfProg  = assignment && startDate
    ? workingDaysElapsed(startDate, getDaysOff(assignment))+1 : 0;

  // Last 7 days for week strip
  const last7 = Array.from({length:7},(_,i)=>{
    const d=new Date(today+"T00:00:00"); d.setDate(d.getDate()-(6-i));
    const ds=d.toISOString().split("T")[0];
    const log=logs.find(l=>l.log_date===ds);
    const isToday=ds===today;
    return {date:ds,log,isToday,dayName:d.toLocaleDateString("en-GB",{weekday:"short"})};
  });

  function handleSessionClose(completed=false) {
    setShowSession(false);
    if(completed) {
      // Refresh
      supabase.auth.getUser().then(async({data})=>{
        if(!data?.user) return;
        const uid=data.user.id;
        const [{data:lgs}]=await Promise.all([
          (supabase as any).from("hifdh_daily_logs")
            .select("*").eq("student_id",uid)
            .order("log_date",{ascending:false}).limit(60),
        ]);
        const fetchedLogs2=(lgs??[]) as DailyLog[];
        setAllLogs(fetchedLogs2);
        if(DAILY_BOOT_CACHE) DAILY_BOOT_CACHE = { ...DAILY_BOOT_CACHE, logs: fetchedLogs2, full: true };
        // allLogs update triggers the activeAssignIdx useEffect to re-filter logs+todayLog
      });
    }
  }

  /* ── Loading ── */
  if(loading) return(
    <div style={{minHeight:"100dvh",background:G1,display:"flex",flexDirection:"column",
      alignItems:"center",justifyContent:"center",gap:14}}>
      <div style={{width:56,height:56,borderRadius:"50%",border:`3px solid ${GOLD}33`,
        borderTopColor:GOLD,animation:"spin .9s linear infinite"}}/>
      <p style={{color:GOLD,fontFamily:"'Cairo',sans-serif",fontWeight:700,fontSize:13}}>
        Loading your Hifdh schedule…
      </p>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  /* ── No assignment ── */
  if(assignments.length === 0 && !selfAssignOpen) return(
    <div style={{minHeight:embedded?undefined:"100dvh",background:WARM,fontFamily:"'Cairo',sans-serif",
      display:"flex",flexDirection:"column"}}>
      <div style={{background:`linear-gradient(160deg,${G1},${G2})`,padding:"14px 16px",
        display:"flex",alignItems:"center",gap:12}}>
        {!embedded && <button onClick={()=>navigate(-1)}
          style={{width:36,height:36,borderRadius:10,border:"none",cursor:"pointer",
            background:"rgba(255,255,255,.12)",color:W,display:"flex",alignItems:"center",
            justifyContent:"center"}}>
          <ArrowLeft size={18}/>
        </button>}
        <p style={{margin:0,fontWeight:900,fontSize:15,color:W}}>Daily Hifdh Revision</p>
      </div>
      <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",
        justifyContent:"center",padding:32,gap:16,textAlign:"center"}}>
        <div style={{width:80,height:80,borderRadius:"50%",background:`${G1}0d`,
          display:"flex",alignItems:"center",justifyContent:"center"}}>
          <BookOpen size={34} color={G3}/>
        </div>
        <p style={{margin:0,fontWeight:800,fontSize:17,color:G1}}>No Programme Assigned</p>
        <p style={{margin:0,fontSize:13,color:"#6B7280",lineHeight:1.7,maxWidth:280}}>
          Your teacher hasn't assigned a daily Hifdh revision programme yet.
          You can create your own revision portion below, even before a teacher assigns a programme.
        </p>
        <button onClick={()=>{setSelfAssignError("");setSelfAssignOpen(true);}}
          style={{marginTop:8,padding:"12px 22px",borderRadius:12,border:0,
            background:GOLD,color:G0,fontWeight:900,fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>
          ＋ Create my revision portion
        </button>
        {!embedded && <button onClick={()=>navigate(-1)}
          style={{marginTop:8,padding:"12px 28px",borderRadius:12,border:`1.5px solid ${G2}`,
            background:W,color:G1,fontWeight:800,fontSize:13,cursor:"pointer",fontFamily:"inherit"}}>
          Go Back
        </button>}
      </div>
    </div>
  );

  /* ══════════════════ MAIN RENDER ══════════════════════════════ */
  return (
    <>
      <style>{`
        @keyframes spin { to{transform:rotate(360deg)} }
        @keyframes slideUp { from{transform:translateY(10px);opacity:0} to{transform:translateY(0);opacity:1} }
        * { box-sizing:border-box; }
      `}</style>

      {/* Session overlay */}
      {showSession&&userId&&assignment&&(
        <SessionOverlay
          assignment={assignment}
          userId={userId}
          todayPages={todayPages}
          onClose={handleSessionClose}
          todayLog={todayLog}
        />
      )}

      <div style={{minHeight:embedded?undefined:"100dvh",background:WARM,display:"flex",flexDirection:"column",
        fontFamily:"'Cairo',sans-serif",maxWidth:600,width:"100%",minWidth:0,boxSizing:"border-box",margin:"0 auto"}}>

        {/* ── Header ─────────────────────────────────────────────── */}
        <div style={{flexShrink:0,background:`linear-gradient(165deg,${G0} 0%,${G1} 60%,${G2} 100%)`,
          padding:"0 0 20px",overflow:"hidden",position:"relative"}}>
          {/* Geometric decoration */}
          <div style={{position:"absolute",top:-40,right:-40,width:180,height:180,
            borderRadius:"50%",border:`1px solid ${GOLD}18`,opacity:.6}}/>
          <div style={{position:"absolute",top:-20,right:-20,width:120,height:120,
            borderRadius:"50%",border:`1px solid ${GOLD}12`}}/>
          <div style={{position:"absolute",bottom:-30,left:-30,width:140,height:140,
            borderRadius:"50%",border:`1px solid ${GOLD}10`}}/>

          {!embedded && (
          <div style={{padding:"14px 16px",display:"flex",alignItems:"center",gap:12,
            position:"relative",zIndex:1}}>
            {!embedded && <button onClick={()=>navigate(-1)}
              style={{width:36,height:36,borderRadius:10,border:"none",cursor:"pointer",
                background:"rgba(255,255,255,.1)",color:W,
                display:"flex",alignItems:"center",justifyContent:"center"}}>
              <ArrowLeft size={18}/>
            </button>}
            <div style={{flex:1}}>
              <p style={{margin:0,fontWeight:900,fontSize:15,color:W,letterSpacing:-.2}}>
                Daily Hifdh Revision
              </p>
              <p style={{margin:0,fontSize:10,color:`${GOLD}aa`}}>
                مراجعة الحفظ اليومية — {studentName}
              </p>
            </div>
            <div style={{fontFamily:"'Amiri',serif",color:GOLD,fontSize:"1.3em"}}>﷽</div>
          </div>

          )}

          {/* Stats strip */}
          <div style={{padding:"0 16px",position:"relative",zIndex:1,
            display:"grid",gridTemplateColumns:"1fr 1fr 1fr 1fr",gap:8}}>
            {[
              {icon:<Flame size={14} color={GOLD}/>,   label:"Streak",  value:`${streak}d`,  sub:"days"},
              {icon:<CheckCircle2 size={14} color="#86EFAC"/>, label:"Done", value:String(doneCount), sub:`of ${totalDays}`},
              {icon:<AlertCircle size={14} color="#FCA5A5"/>,  label:"Missed",value:String(missedDays.length),sub:"days"},
              {icon:<BarChart2 size={14} color="#93C5FD"/>, label:"Avg",   value:avgScore!=null?`${avgScore}%`:"—",sub:"score"},
            ].map(s=>(
              <div key={s.label} style={{background:"rgba(255,255,255,.07)",borderRadius:12,
                padding:"10px 6px",textAlign:"center",border:"1px solid rgba(255,255,255,.08)"}}>
                <div style={{display:"flex",justifyContent:"center",marginBottom:4}}>{s.icon}</div>
                <p style={{margin:0,fontWeight:900,fontSize:16,color:W,lineHeight:1}}>{s.value}</p>
                <p style={{margin:"2px 0 0",fontSize:8,color:"rgba(255,255,255,.4)",fontWeight:600,
                  textTransform:"uppercase",letterSpacing:.3}}>{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* ── Tabs ─────────────────────────────────────────────── */}
        <div style={{flexShrink:0,background:W,borderBottom:`1px solid ${BRD}`,
          display:"flex",padding:"0 4px"}}>
          {([["today","Today","📅"],["schedule","Schedule","📋"],["history","History","📊"]] as const).map(([t,label,emoji])=>(
            <button key={t} onClick={()=>setTab(t)}
              style={{flex:1,padding:"12px 6px",border:"none",cursor:"pointer",background:"transparent",
                fontFamily:"inherit",fontWeight:tab===t?800:600,fontSize:12,
                color:tab===t?G2:"#9CA3AF",
                borderBottom:tab===t?`2.5px solid ${G2}`:"2.5px solid transparent",
                transition:"all .15s"}}>
              {emoji} {label}
            </button>
          ))}
        </div>

        {/* ── Content ──────────────────────────────────────────── */}
        <div style={{flex:1,overflowY:"auto",padding:"14px 14px 32px",
          display:"flex",flexDirection:"column",gap:12}}>

          {tab==="today" && <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,padding:14}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}>
              <div><p style={{margin:0,fontWeight:900,fontSize:13,color:G1}}>My Revision Portions</p><p style={{margin:"3px 0 0",fontSize:10,color:"#777"}}>Create a mix of Surahs, Hizbs, Juz and page ranges.</p></div>
              <button onClick={()=>{setSelfEditingId(null);setSelfSegments([]);setSelfDailyPages(1);setSelfAssignError("");setSelfAssignOpen(true);}} style={{border:0,borderRadius:10,padding:"10px 12px",background:G2,color:W,fontWeight:800,fontSize:11}}>＋ Create</button>
            </div>
            {assignments.filter(a=>{try{return JSON.parse(a.notes||"{}").selfAssigned===true;}catch{return false;}}).map(a=><div key={a.id} style={{marginTop:10,padding:10,borderRadius:11,border:"1px solid "+BRD,background:W}}>
              <div style={{fontSize:11,fontWeight:800,color:G1}}>{parseSegments(a.notes).map(segmentLabel).join(" · ")||a.mode+" "+(a.selected_items||[]).join(", ")}</div>
              <div style={{fontSize:10,color:"#777",marginTop:3}}>{a.daily_pages} pages per day</div>
              <div style={{display:"flex",gap:8,marginTop:8}}>
                <button onClick={()=>openEditSelfAssignment(a)} style={{border:"1px solid "+G2,background:G2+"10",color:G2,borderRadius:8,padding:"6px 12px",fontSize:10,fontWeight:800}}>Edit</button>
                <button onClick={()=>deleteSelfAssignment(a)} style={{border:"1px solid "+FAIL+"55",background:FAIL+"0d",color:FAIL,borderRadius:8,padding:"6px 12px",fontSize:10,fontWeight:800}}>Delete</button>
              </div>
            </div>)}
          </div>}
          {selfAssignOpen && <div onClick={()=>setSelfAssignOpen(false)} style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,.62)",display:"flex",alignItems:"flex-end",justifyContent:"center",padding:10}}>
            <div onClick={e=>e.stopPropagation()} style={{width:"100%",maxWidth:560,maxHeight:"88dvh",overflowY:"auto",background:WARM,borderRadius:20,padding:16,fontFamily:"'Cairo',sans-serif"}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><b style={{color:G1}}>{selfEditingId?"Edit your revision portion":"Build your revision portion"}</b><button onClick={()=>setSelfAssignOpen(false)} style={{border:0,background:"transparent",fontSize:22}}>×</button></div>
              <p style={{fontSize:11,color:"#777",margin:"4px 0 12px"}}>Add multiple formats to one assignment. Overlapping pages are combined automatically.</p>
              <label style={{fontSize:11,fontWeight:800,color:G2}}>Selection format</label>
              <select value={segmentKind} onChange={e=>setSegmentKind(e.target.value as any)} style={{width:"100%",padding:12,borderRadius:10,border:`1px solid ${BRD}`,margin:"5px 0 10px",background:W,fontFamily:"inherit"}}>
                <option value="surah">Surah</option><option value="verses">Verse range</option><option value="hizb">Hizb</option><option value="juz">Juz</option><option value="pages">Page range</option>
              </select>
              {segmentKind==="verses" ? <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:7}}><label style={{fontSize:10}}>Surah<select value={verseSurah} onChange={e=>setVerseSurah(Number(e.target.value))} style={{display:"block",width:"100%",padding:9,borderRadius:8,border:`1px solid ${BRD}`}}>{SURAHS.map(s=><option key={s.num} value={s.num}>{s.num}. {s.name}</option>)}</select></label><label style={{fontSize:10}}>From ayah<input type="number" min="1" value={verseFrom} onChange={e=>setVerseFrom(Number(e.target.value))} style={{width:"100%",padding:9,borderRadius:8,border:`1px solid ${BRD}`}}/></label><label style={{fontSize:10}}>To ayah<input type="number" min="1" value={verseTo} onChange={e=>setVerseTo(Number(e.target.value))} style={{width:"100%",padding:9,borderRadius:8,border:`1px solid ${BRD}`}}/></label></div> : segmentKind==="pages" ? <div style={{display:"flex",gap:8}}>
                <label style={{flex:1,fontSize:11}}>From page<input type="number" min="1" max="604" value={segmentFrom} onChange={e=>setSegmentFrom(Number(e.target.value))} style={{width:"100%",padding:10,borderRadius:9,border:`1px solid ${BRD}`}}/></label>
                <label style={{flex:1,fontSize:11}}>To page<input type="number" min="1" max="604" value={segmentTo} onChange={e=>setSegmentTo(Number(e.target.value))} style={{width:"100%",padding:10,borderRadius:9,border:`1px solid ${BRD}`}}/></label>
              </div> : <label style={{fontSize:11}}>{segmentKind==="surah"?"Surah number (1–114)":segmentKind==="hizb"?"Hizb number (1–60)":"Juz number (1–30)"}
                <input type="text" inputMode="text" placeholder="e.g. 1 or 1-3" value={segmentValueText} onChange={e=>{setSegmentValueText(e.target.value);setSegmentValue(Number(e.target.value)||1);}} style={{display:"block",width:"100%",padding:10,borderRadius:9,border:`1px solid ${BRD}`,marginTop:5}}/><span style={{display:"block",fontSize:10,color:"#777",marginTop:4}}>You can enter a single number or a range such as 1-3.</span>
              </label>}
              <button onClick={addSelfSegment} style={{marginTop:10,width:"100%",padding:11,borderRadius:10,border:`1px solid ${G2}`,background:G2+"12",color:G2,fontWeight:900}}>＋ Add portion</button>
              <div style={{marginTop:14}}>
                <label style={{fontSize:11,fontWeight:800,color:G2,display:"block",marginBottom:7}}>Pages to revise per day</label>
                <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:6}}>
                  {[0.5,1,2,3,5].map(n=><button key={n} type="button" onClick={()=>setSelfDailyPages(n)} style={{padding:"10px 3px",borderRadius:9,border:`1.5px solid ${selfDailyPages===n?G2:BRD}`,background:selfDailyPages===n?G2:W,color:selfDailyPages===n?W:G1,fontWeight:800,fontSize:12}}>{n===0.5?"½":n}</button>)}
                </div>
                <label style={{fontSize:11,fontWeight:700,color:G1,display:"block",marginTop:10}}>Or enter your own amount (up to 604 pages)
                  <input type="number" min="0.5" max="604" step="0.5" value={selfDailyPages} onChange={e=>setSelfDailyPages(Math.max(0.5,Math.min(604,Number(e.target.value)||0.5)))} style={{display:"block",width:"100%",boxSizing:"border-box",padding:10,borderRadius:9,border:"1px solid "+BRD,marginTop:5,background:W,fontFamily:"inherit"}}/>
                </label>
                <p style={{fontSize:10,color:"#777",margin:"6px 0 0"}}>Choose a preset or type any amount from half a page up to 604 pages per day.</p>
              </div>
              {selfSegments.length>0 && <div style={{marginTop:14,background:W,borderRadius:12,padding:12}}>
                <b style={{fontSize:11,color:G1}}>Selected portions ({selfSegments.length})</b>
                {selfSegments.map((s,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 0",borderBottom:`1px solid ${BRD}`,fontSize:12}}>
                  <span>{segmentLabel(s)}</span><button onClick={()=>setSelfSegments(prev=>prev.filter((_,n)=>n!==i))} style={{border:0,background:"transparent",color:FAIL,fontWeight:800}}>Remove</button>
                </div>)}
                <p style={{fontSize:10,color:"#777",margin:"8px 0 0"}}>{segmentsToPages(selfSegments).length} unique Mushaf pages.</p>
              </div>}
              {selfAssignError&&<p style={{fontSize:11,color:FAIL,margin:"8px 0"}}>{selfAssignError}</p>}
        <button disabled={!selfSegments.length||selfAssignSaving} onClick={saveSelfAssignment} style={{marginTop:14,width:"100%",padding:14,border:0,borderRadius:12,background:selfSegments.length&&!selfAssignSaving?GOLD:"#ccc",color:G0,fontWeight:900}}>{selfAssignSaving?"Saving to your account…":selfEditingId?"Update revision portion":"Save my revision portion"}</button>
            </div>
          </div>}
          {/* ════ TAB: TODAY ════ */}
          {tab==="today"&&(
            <>
          {/* ── Multi-assignment switcher (shown only when >1 active assignment) ── */}
          {assignments.length > 1 && (
            <div style={{display:"flex",gap:6,overflowX:"auto",paddingBottom:4,scrollbarWidth:"none" as any}}>
              {assignments.map((a, i) => {
                const modeLabel = a.mode==="juz"?"Juz":a.mode==="hizb"?"Hizb":"Surah";
                const items = (a.selected_items||[]).slice(0,3).join(", ")+(a.selected_items?.length>3?"…":"");
                const isActive = i === activeAssignIdx;
                return (
                  <button key={a.id} onClick={()=>{ setActiveAssignIdx(i); setShowSession(false); }}
                    style={{flexShrink:0,padding:"8px 14px",borderRadius:12,border:`2px solid ${isActive?GOLD:BRD}`,
                      background:isActive?`linear-gradient(135deg,${G1},${G2})`:W,
                      color:isActive?W:G2,fontWeight:800,fontSize:11,cursor:"pointer",
                      fontFamily:"inherit",transition:"all .15s",
                      boxShadow:isActive?`0 2px 12px ${G1}44`:"none"}}>
                    <span style={{color:isActive?GOLD_L:"#9CA3AF",fontSize:9,display:"block",fontWeight:700,
                      textTransform:"uppercase",letterSpacing:.4,marginBottom:2}}>
                      Programme {i+1}
                    </span>
                    {modeLabel} {items}
                  </button>
                );
              })}
            </div>
          )}

              {/* Today's hero card */}
              <div style={{borderRadius:20,overflow:"hidden",
                background:todayDone
                  ?`linear-gradient(135deg,#052e16,#14532d)`
                  :`linear-gradient(135deg,${G1},${G2})`,
                border:todayDone?"1px solid #22c55e33":`1px solid ${GOLD}33`,
                boxShadow:todayDone?"0 4px 24px rgba(22,163,74,.15)":`0 4px 24px ${G1}44`,
                animation:"slideUp .35s ease"}}>
                <div style={{padding:"20px 18px"}}>
                  <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",
                    marginBottom:14}}>
                    <div>
                      <p style={{margin:0,fontSize:10,fontWeight:700,
                        color:todayDone?"rgba(255,255,255,.85)":"rgba(255,255,255,.5)",
                        textTransform:"uppercase",letterSpacing:.6}}>TODAY'S REVISION</p>
                      <p style={{margin:"3px 0 0",fontWeight:900,fontSize:22,color:W,letterSpacing:-.5}}>
                        {todayDone?"Session Complete! ✓":`Day ${dayOfProg} of ${totalDays}`}
                      </p>
                      {cycleInfo?.cumulative && !todayDone && (
                        <p style={{margin:"4px 0 0",fontSize:11,fontWeight:700,color:`${GOLD}`,lineHeight:1.4}}>
                          Cycle {cycleInfo.cycleNumber} · Day {cycleInfo.cycleDay} of {CYCLE_LENGTH}
                          {" · "}{todayPages.length} page{todayPages.length>1?"s":""} to revise
                          {cycleInfo.cycleDay>1 ? ` (${cycleInfo.cycleDay-1} previous + new)` : " (new page)"}
                        </p>
                      )}
                    </div>
                    {todayDone
                      ?<div style={{width:44,height:44,borderRadius:12,background:"rgba(255,255,255,.16)",
                          display:"flex",alignItems:"center",justifyContent:"center"}}>
                        <CheckCircle2 size={26} color="#bbf7d0"/>
                       </div>
                      :<div style={{textAlign:"center"}}>
                        <p style={{margin:0,fontWeight:900,fontSize:26,color:GOLD}}>{todayPages[0]}</p>
                        <p style={{margin:0,fontSize:8,fontWeight:700,color:`${GOLD}88`,
                          textTransform:"uppercase",letterSpacing:.5}}>
                          {todayPages.length>1?`–${todayPages[todayPages.length-1]}`:""} PAGE
                        </p>
                       </div>
                    }
                  </div>

                  {/* Program progress bar */}
                  <div style={{marginBottom:14}}>
                    <div style={{display:"flex",justifyContent:"space-between",
                      marginBottom:5,fontSize:11,color:todayDone?"rgba(255,255,255,.9)":"rgba(255,255,255,.5)",fontWeight:700}}>
                      <span>Program Progress</span>
                      <span>{pct}%</span>
                    </div>
                    <div style={{height:6,borderRadius:4,background:"rgba(255,255,255,.15)",overflow:"hidden"}}>
                      <div style={{height:"100%",borderRadius:4,
                        background:todayDone?"#22c55e":`linear-gradient(to right,${GOLD},${GOLD_L})`,
                        width:`${pct}%`,transition:"width .5s"}}/>
                    </div>
                    <div style={{marginTop:4,display:"flex",justifyContent:"space-between",
                      fontSize:10,color:todayDone?"rgba(255,255,255,.8)":"rgba(255,255,255,.35)",fontWeight:600}}>
                      <span>{doneCount} days done</span>
                      <span>{totalDays-doneCount} remaining</span>
                    </div>
                  </div>

                  {todayDone?(
                    <>
                      {todayLog?.avg_score!=null&&(
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8,marginBottom:14}}>
                          {[
                            {label:"Recitation", value:`${todayLog.session_data?.recitation_score??todayLog.avg_score}%`, color:onDark(todayLog.session_data?.recitation_score??todayLog.avg_score)},
                            {label:"Test",       value:`${todayLog.session_data?.test_score??0}%`, color:onDark(todayLog.session_data?.test_score??0)},
                            {label:"Overall",    value:`${todayLog.avg_score}%`, color:onDark(todayLog.avg_score)},
                          ].map(s=>(
                            <div key={s.label} style={{background:"rgba(0,0,0,.28)",border:"1px solid rgba(255,255,255,.14)",borderRadius:12,
                              padding:"10px 6px",textAlign:"center"}}>
                              <p style={{margin:0,fontWeight:900,fontSize:20,color:(s as any).color||W}}>{s.value}</p>
                              <p style={{margin:"2px 0 0",fontSize:10,fontWeight:700,color:"rgba(255,255,255,.85)",letterSpacing:.4,
                                textTransform:"uppercase"}}>{s.label}</p>
                            </div>
                          ))}
                        </div>
                      )}
                      <div style={{padding:"12px 14px",borderRadius:12,background:"rgba(0,0,0,.25)",
                        textAlign:"center"}}>
                        <p style={{margin:0,fontSize:13,fontWeight:600,color:"rgba(255,255,255,.95)"}}>
                          Come back tomorrow for your next page, biiznillah! 🌙
                        </p>
                      </div>
                    </>
                  ):(
                    <>
                      <div style={{display:"flex",gap:8,marginBottom:14}}>
                        <div style={{flex:1,padding:"10px",background:"rgba(255,255,255,.07)",
                          borderRadius:12,border:"1px solid rgba(255,255,255,.08)"}}>
                          <p style={{margin:0,fontSize:9,fontWeight:700,color:"rgba(255,255,255,.4)",
                            textTransform:"uppercase",letterSpacing:.4}}>Mode</p>
                          <p style={{margin:"2px 0 0",fontWeight:800,fontSize:13,color:W}}>
                            {assignment.mode==="juz"?"Juz":assignment.mode==="hizb"?"Hizb":"Surah"}
                            {" "}{assignment.selected_items.slice(0,3).join(", ")}
                            {assignment.selected_items.length>3?"…":""}
                          </p>
                        </div>
                        <div style={{flex:1,padding:"10px",background:"rgba(255,255,255,.07)",
                          borderRadius:12,border:"1px solid rgba(255,255,255,.08)"}}>
                          <p style={{margin:0,fontSize:9,fontWeight:700,color:"rgba(255,255,255,.4)",
                            textTransform:"uppercase",letterSpacing:.4}}>Pages Today</p>
                          <p style={{margin:"2px 0 0",fontWeight:900,fontSize:13,color:GOLD}}>
                            {todayPages[0]}{todayPages.length>1?`–${todayPages[todayPages.length-1]}`:""}
                          </p>
                        </div>
                      </div>
                    {/* Smart CTA: if recitation done but quiz pending, show Resume Quiz */}
                    {todayLog && !todayLog.completed && (todayLog.session_data?.recitation_score ?? 0) >= PASS_THRESHOLD ? (
                      <>
                        <div style={{padding:"10px 12px",borderRadius:10,background:`${AMBER}12`,border:`1px solid ${AMBER}33`,marginBottom:8}}>
                          <p style={{margin:0,fontSize:12,fontWeight:700,color:AMBER}}>
                            ✅ Recitation passed ({todayLog.session_data?.recitation_score}%) — Complete your quiz to finish today's session!
                          </p>
                        </div>
                        <button onClick={()=>setShowSession(true)}
                          style={{width:"100%",padding:"15px",borderRadius:14,border:"none",cursor:"pointer",
                            background:`linear-gradient(135deg,${PURPLE},#6d28d9)`,
                            color:W,fontWeight:900,fontSize:15,fontFamily:"inherit",
                            display:"flex",alignItems:"center",justifyContent:"center",gap:8,
                            boxShadow:`0 4px 20px ${PURPLE}55`}}>
                          <Target size={18}/> Resume — Take the Quiz Now
                        </button>
                      </>
                    ) : (
                      <button onClick={()=>setShowSession(true)}
                        style={{width:"100%",padding:"15px",borderRadius:14,border:"none",cursor:"pointer",
                          background:`linear-gradient(135deg,${GOLD},${GOLD_L})`,
                          color:G0,fontWeight:900,fontSize:15,fontFamily:"inherit",
                          display:"flex",alignItems:"center",justifyContent:"center",gap:8,
                          boxShadow:`0 4px 20px ${GOLD}55`}}>
                        <Mic size={18}/> Start Today's Session
                      </button>
                    )}
                    </>
                  )}
                </div>
              </div>

              {/* All-Days History Strip */}
              <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,
                padding:"14px 14px 12px"}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
                  <p style={{margin:0,fontSize:10,fontWeight:800,color:G3,
                    textTransform:"uppercase",letterSpacing:.5}}>Daily History — Tap to view</p>
                  <div style={{display:"flex",gap:10,fontSize:9,fontWeight:700}}>
                    <span style={{color:PASS}}>✓ {doneCount}</span>
                    <span style={{color:FAIL}}>✗ {missedDays.length}</span>
                    <span style={{color:"#9CA3AF"}}>• {totalDays-doneCount-missedDays.length}</span>
                  </div>
                </div>
                <div style={{display:"flex",gap:6,overflowX:"auto",paddingBottom:8,
                  scrollbarWidth:"none" as any}}>
                  {programDays.map((day)=>{
                    const isDone  =day.status==="done";
                    const isMiss  =day.status==="missed";
                    const isToday2=day.status==="today";
                    const clickable=isDone||isMiss;
                    const bg  =isDone?`${PASS}20`:isMiss?`${FAIL}15`:isToday2?`${GOLD}18`:"#F3F4F6";
                    const bdr =isDone?PASS:isMiss?FAIL:isToday2?GOLD:"#E5E7EB";
                    return(
                      <div key={day.date}
                        onClick={()=>clickable&&setSelectedDay(day)}
                        style={{flexShrink:0,display:"flex",flexDirection:"column",
                          alignItems:"center",gap:3,cursor:clickable?"pointer":"default"}}>
                        <div style={{width:36,height:36,borderRadius:"50%",
                          background:bg,border:`2px solid ${bdr}`,
                          display:"flex",alignItems:"center",justifyContent:"center",
                          boxShadow:isToday2?`0 0 0 3px ${GOLD}33`:undefined,
                          transition:"transform .1s"}}
                          onMouseEnter={e=>{if(clickable)(e.currentTarget as HTMLDivElement).style.transform="scale(1.15)";}}
                          onMouseLeave={e=>{(e.currentTarget as HTMLDivElement).style.transform="scale(1)";}}>
                          {isDone
                            ?<CheckCircle2 size={13} color={PASS}/>
                            :isMiss
                            ?<AlertCircle size={12} color={FAIL}/>
                            :isToday2
                            ?<Play size={11} color={GOLD}/>
                            :<span style={{fontSize:8,fontWeight:700,color:"#C4C4C4"}}>{day.dayNum}</span>}
                        </div>
                        <span style={{fontSize:7,fontWeight:700,
                          color:isToday2?G2:"#9CA3AF",textTransform:"uppercase"}}>
                          {isToday2?"Now":`D${day.dayNum}`}
                        </span>
                        {isDone&&day.log?.avg_score!=null&&(
                          <span style={{fontSize:7,fontWeight:800,color:scoreColor(day.log.avg_score)}}>
                            {day.log.avg_score}%
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p style={{margin:"4px 0 0",fontSize:9,color:"#9CA3AF",textAlign:"center"}}>
                  Tap ✓ or ✗ to see session details & audio
                </p>
              </div>

              {/* Assignment info */}
              {startDate&&(
                <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,padding:"14px"}}>
                  <p style={{margin:"0 0 10px",fontSize:10,fontWeight:800,color:G3,
                    textTransform:"uppercase",letterSpacing:.5}}>Programme Details</p>
                  <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                    {[
                      {label:"Started",  value:fmtDate(startDate)},
                      {label:"Total Days",value:String(totalDays)},
                      {label:"Pages/Day", value:String(assignment.daily_pages)},
                      {label:"Day Off",value:getDaysOff(assignment).length>0?["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][getDaysOff(assignment)[0]]:"None"},
                      {label:"Pass Mark",value:`${PASS_THRESHOLD}%`},
                    ].map(s=>(
                      <div key={s.label} style={{padding:"10px 12px",borderRadius:12,
                        background:`${G1}06`,border:`1px solid ${BRD}`}}>
                        <p style={{margin:0,fontSize:9,fontWeight:700,color:"#9CA3AF",
                          textTransform:"uppercase",letterSpacing:.4}}>{s.label}</p>
                        <p style={{margin:"3px 0 0",fontWeight:800,fontSize:13,color:G1}}>{s.value}</p>
                      </div>
                    ))}
                  </div>
                  {teacherNote(assignment.notes)&&(
                    <div style={{marginTop:10,padding:"10px 12px",borderRadius:10,
                      background:`${GOLD}0d`,border:`1px solid ${GOLD}33`}}>
                      <p style={{margin:0,fontSize:10,fontWeight:700,color:"#92400E"}}>📝 Teacher's Note</p>
                      <p style={{margin:"3px 0 0",fontSize:12,color:"#78350F"}}>{teacherNote(assignment.notes)}</p>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ════ TAB: SCHEDULE ════ */}
          {tab==="schedule"&&(
            <>
              {/* Overall progress */}
              <div style={{background:`linear-gradient(135deg,${G1},${G2})`,borderRadius:18,
                padding:"16px",border:`1px solid ${GOLD}22`,animation:"slideUp .3s ease"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
                  <div>
                    <p style={{margin:0,fontWeight:900,fontSize:15,color:W}}>Programme Overview</p>
                    <p style={{margin:0,fontSize:11,color:"rgba(255,255,255,.5)"}}>
                      {startDate?`Started ${fmtDate(startDate)}`:""}
                    </p>
                  </div>
                  <div style={{textAlign:"center"}}>
                    <p style={{margin:0,fontWeight:900,fontSize:28,color:GOLD}}>{pct}%</p>
                    <p style={{margin:0,fontSize:9,fontWeight:700,color:`${GOLD}88`,textTransform:"uppercase"}}>
                      Complete
                    </p>
                  </div>
                </div>
                <div style={{height:8,borderRadius:4,background:"rgba(255,255,255,.15)",overflow:"hidden"}}>
                  <div style={{height:"100%",borderRadius:4,width:`${pct}%`,
                    background:`linear-gradient(to right,${GOLD},${GOLD_L})`,transition:"width .5s"}}/>
                </div>
                <div style={{marginTop:8,display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6}}>
                  {[
                    {label:"Done",   value:doneCount,  color:"#86EFAC"},
                    {label:"Missed", value:missedDays.length, color:"#FCA5A5"},
                    {label:"Left",   value:Math.max(0,totalDays-doneCount-missedDays.length), color:"rgba(255,255,255,.4)"},
                  ].map(s=>(
                    <div key={s.label} style={{background:"rgba(255,255,255,.07)",borderRadius:8,
                      padding:"6px",textAlign:"center"}}>
                      <p style={{margin:0,fontWeight:800,fontSize:14,color:s.color}}>{s.value}</p>
                      <p style={{margin:0,fontSize:8,fontWeight:700,color:"rgba(255,255,255,.3)",
                        textTransform:"uppercase"}}>{s.label}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Day list */}
              <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,overflow:"hidden"}}>
                <button onClick={()=>setScheduleOpen(o=>!o)}
                  style={{width:"100%",padding:"13px 14px",border:"none",cursor:"pointer",
                    background:"transparent",display:"flex",alignItems:"center",gap:8,fontFamily:"inherit"}}>
                  <CalendarDays size={14} color={G3}/>
                  <span style={{flex:1,textAlign:"left",fontSize:11,fontWeight:800,color:G1,
                    textTransform:"uppercase",letterSpacing:.5}}>
                    Day-by-Day Schedule ({programDays.length} days)
                  </span>
                  {scheduleOpen?<ChevronUp size={14} color="#9CA3AF"/>:<ChevronDown size={14} color="#9CA3AF"/>}
                </button>

                {scheduleOpen&&(
                  <div style={{borderTop:`1px solid ${BRD}`,maxHeight:420,overflowY:"auto"}}>
                    {programDays.map((day,i)=>{
                      const isDone  = day.status==="done";
                      const isMiss  = day.status==="missed";
                      const isToday = day.status==="today";
                      const isFuture= day.status==="future";
                      const dotColor= isDone?PASS:isMiss?FAIL:isToday?GOLD:"#E5E7EB";
                      return(
                        <div key={day.date}
                          style={{padding:"10px 14px",borderBottom:i<programDays.length-1?`1px solid #F9FAFB`:"none",
                            background:isToday?`${GOLD}08`:isDone?`${PASS}05`:"transparent",
                            display:"flex",alignItems:"center",gap:10}}>
                          <div style={{width:28,height:28,borderRadius:"50%",flexShrink:0,
                            background:isDone?`${PASS}18`:isMiss?`${FAIL}12`:isToday?`${GOLD}18`:"#F3F4F6",
                            border:`2px solid ${dotColor}`,
                            display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,fontWeight:800,
                            color:dotColor}}>
                            {isDone?"✓":isMiss?"!":String(day.dayNum)}
                          </div>
                          <div style={{flex:1}}>
                            <div style={{display:"flex",alignItems:"center",gap:6}}>
                              <span style={{fontWeight:700,fontSize:12,color:isToday?G1:"#374151"}}>
                                {isToday?"📅 TODAY — ":""}{fmtDate(day.date)}
                              </span>
                              {isToday&&<span style={{padding:"1px 7px",borderRadius:6,background:GOLD,
                                color:G0,fontSize:8,fontWeight:900}}>NOW</span>}
                            </div>
                            <div style={{fontSize:11,color:"#9CA3AF",marginTop:1}}>
                              Page{day.pages.length>1?"s":""}{" "}
                              {day.pages[0]}{day.pages.length>1?`–${day.pages[day.pages.length-1]}`:""}
                              {day.log?.avg_score!=null&&(
                                <span style={{marginLeft:8,fontWeight:700,
                                  color:scoreColor(day.log.avg_score)}}>
                                  {day.log.avg_score}%
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{padding:"2px 8px",borderRadius:8,fontSize:9,fontWeight:800,
                            background:isDone?`${PASS}18`:isMiss?`${FAIL}12`:isToday?`${GOLD}18`:"#F3F4F6",
                            color:isDone?PASS:isMiss?FAIL:isToday?AMBER:"#9CA3AF"}}>
                            {isDone?"Done":isMiss?"Missed":isToday?"Today":"—"}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ════ TAB: HISTORY ════ */}
          {tab==="history"&&(
            <>
              {/* Summary bar */}
              <div style={{background:`linear-gradient(135deg,${G1},${G2})`,borderRadius:18,
                padding:"14px 16px",border:`1px solid ${GOLD}22`,animation:"slideUp .3s ease"}}>
                <p style={{margin:"0 0 10px",fontWeight:900,fontSize:14,color:W}}>Overall Performance</p>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8}}>
                  {[
                    {label:"Sessions",  value:String(logs.filter(l=>l.completed).length), icon:<CheckCircle2 size={13} color="#86EFAC"/>},
                    {label:"Avg Score", value:avgScore!=null?`${avgScore}%`:"—",          icon:<Star size={13} color={GOLD}/>},
                    {label:"Best Streak",value:`${streak}d`,                              icon:<Flame size={13} color="#FCA5A5"/>},
                  ].map(s=>(
                    <div key={s.label} style={{background:"rgba(255,255,255,.08)",borderRadius:12,
                      padding:"10px 8px",textAlign:"center",border:"1px solid rgba(255,255,255,.08)"}}>
                      <div style={{display:"flex",justifyContent:"center",marginBottom:4}}>{s.icon}</div>
                      <p style={{margin:0,fontWeight:900,fontSize:18,color:W}}>{s.value}</p>
                      <p style={{margin:"2px 0 0",fontSize:8,fontWeight:700,color:"rgba(255,255,255,.4)",
                        textTransform:"uppercase"}}>{s.label}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Log list */}
              {logs.filter(l=>l.completed).length===0?(
                <div style={{background:W,borderRadius:16,border:`1px solid ${BRD}`,
                  padding:"32px",textAlign:"center"}}>
                  <TrendingUp size={32} color="#D1D5DB" style={{margin:"0 auto 10px"}}/>
                  <p style={{margin:0,fontWeight:700,fontSize:13,color:"#9CA3AF"}}>No sessions yet</p>
                  <p style={{margin:"5px 0 0",fontSize:12,color:"#D1D5DB"}}>
                    Start your first session to see history here.
                  </p>
                </div>
              ):(
                <div style={{display:"flex",flexDirection:"column",gap:8}}>
                  {logs.filter(l=>l.completed).map(log=>(
                    <div key={log.id} style={{background:W,borderRadius:14,
                      border:`1px solid ${BRD}`,overflow:"hidden"}}>
                      <button onClick={()=>setHistoryOpen(h=>h===log.id?null:log.id)}
                        style={{width:"100%",padding:"12px 14px",border:"none",cursor:"pointer",
                          background:"transparent",display:"flex",alignItems:"center",gap:10,
                          fontFamily:"inherit"}}>
                        <div style={{width:36,height:36,borderRadius:10,flexShrink:0,
                          background:log.avg_score!=null?`${scoreColor(log.avg_score)}18`:"#F3F4F6",
                          display:"flex",alignItems:"center",justifyContent:"center",
                          fontSize:13,fontWeight:900,color:log.avg_score!=null?scoreColor(log.avg_score):"#9CA3AF"}}>
                          {log.avg_score!=null?`${log.avg_score}%`:"✓"}
                        </div>
                        <div style={{flex:1,textAlign:"left"}}>
                          <p style={{margin:0,fontWeight:700,fontSize:13,color:"#111827"}}>
                            {fmtDate(log.log_date)}
                          </p>
                          <p style={{margin:0,fontSize:10,color:"#9CA3AF"}}>
                            {log.pages_revised??todayPages.length} page{(log.pages_revised??1)!==1?"s":""} revised
                            {log.duration_secs?` · ${fmtSecs(log.duration_secs)}`:""}
                          </p>
                        </div>
                        {log.session_data?.teacher_override&&(
                          <span style={{fontSize:9,fontWeight:800,padding:"2px 7px",borderRadius:6,background:"#EDE9FE",color:"#7c3aed"}}>📝 Reviewed</span>
                        )}
                        {historyOpen===log.id?<ChevronUp size={14} color="#9CA3AF"/>:<ChevronDown size={14} color="#9CA3AF"/>}
                      </button>

                      {historyOpen===log.id&&(
                        <div style={{padding:"0 14px 14px",borderTop:`1px solid #F3F4F6`,
                          animation:"slideUp .2s ease"}}>
                          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:8,marginTop:10}}>
                            {[
                              {label:"Recitation",value:`${log.session_data?.recitation_score??log.avg_score??0}%`},
                              {label:"Test",value:`${log.session_data?.test_score??0}%`},
                              {label:"Duration",value:log.duration_secs?fmtSecs(log.duration_secs):"—"},
                            ].map(s=>(
                              <div key={s.label} style={{background:WARM,borderRadius:10,padding:"8px",
                                textAlign:"center",border:`1px solid ${BRD}`}}>
                                <p style={{margin:0,fontWeight:800,fontSize:14,color:G1}}>{s.value}</p>
                                <p style={{margin:0,fontSize:8,fontWeight:700,color:"#9CA3AF",
                                  textTransform:"uppercase"}}>{s.label}</p>
                              </div>
                            ))}
                          </div>
                          {/* Page breakdown */}
                          {log.session_data?.page_results&&log.session_data.page_results.length>0&&(
                            <div style={{marginTop:10}}>
                              <p style={{margin:"0 0 6px",fontSize:9,fontWeight:800,color:"#9CA3AF",
                                textTransform:"uppercase",letterSpacing:.5}}>Page Scores</p>
                              {log.session_data.page_results.map((r:any)=>(
                                <div key={r.pageNum} style={{display:"flex",alignItems:"center",
                                  gap:8,padding:"5px 0",borderBottom:`1px solid #F3F4F6`}}>
                                  <span style={{fontSize:11,fontWeight:700,color:"#374151",minWidth:50}}>
                                    Page {r.pageNum}
                                  </span>
                                  <div style={{flex:1,height:6,borderRadius:4,background:"#F3F4F6",overflow:"hidden"}}>
                                    <div style={{height:"100%",borderRadius:4,
                                      width:`${r.score}%`,background:scoreColor(r.score)}}/>
                                  </div>
                                  <span style={{fontSize:11,fontWeight:800,color:scoreColor(r.score),minWidth:36}}>
                                    {r.score}%
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                          {log.session_data?.errors&&log.session_data.errors.length>0&&(
                            <div style={{marginTop:10,padding:"10px 12px",borderRadius:10,
                              background:"#FFF7ED",border:"1px solid #FED7AA"}}>
                              <p style={{margin:"0 0 6px",fontSize:9,fontWeight:800,color:AMBER,
                                textTransform:"uppercase"}}>Error Words</p>
                              <div style={{display:"flex",flexWrap:"wrap",gap:4,direction:"rtl"}}>
                                {log.session_data.errors.slice(0,12).map((e:any,i:number)=>(
                                  <span key={i} style={{padding:"3px 9px",borderRadius:7,
                                    background:"#FFEDD5",color:AMBER,
                                    fontSize:13,fontFamily:"'Amiri',serif"}}>{e.word}</span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {selectedDay&&(
        <DayDetailModal
          day={selectedDay}
          totalPagesInProg={totalDays*(assignment?.daily_pages??1)}
          pagesReadSoFar={doneCount*(assignment?.daily_pages??1)}
          onClose={()=>setSelectedDay(null)}
        />
      )}
    </>
  );
}
