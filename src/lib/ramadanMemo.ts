/*
  ramadanMemo.ts — what a student memorises on each day of the Ramadan Journey, and how it is scored.

  • Qur'an: a default plan (below) that works with no setup. The admin can replace any day from "Memorisation content".
  • Hadith & mutun: written by the admin (table ramadan_memo_items). A day with nothing assigned for a track is skipped
    automatically, so the road never gets stuck while content is still being prepared.
*/
import { RAMADAN_YEAR } from "./ramadanJourney";

export type Track = "quran" | "hadith" | "matn";
export const TRACKS: Track[] = ["quran", "hadith", "matn"];
export const TRACK_LABEL: Record<Track, { en: string; ar: string }> = {
  quran: { en: "Qur'an", ar: "القرآن" },
  hadith: { en: "Hadith", ar: "الحديث" },
  matn: { en: "Mutun", ar: "المتون" },
};

/** a stage is passed with this score (0-100) */
export const PASS_SCORE = 70;

export interface MemoItem {
  id: string; day: number; track: Track;
  title: string; titleAr: string;
  /** hadith / matn text, or "" for Qur'an (fetched by surah + ayahs) */
  arabic: string;
  meaning: string; meaningAr: string; source: string;
  surah?: number; from?: number; to?: number;
}

/** Day 1 = Al-Fātiḥah, then Juz' ʿAmma from the end, long surahs split. [surah, from, to] */
export const DEFAULT_QURAN_PLAN: [number, number, number][] = [
  [1, 1, 7], [114, 1, 6], [113, 1, 5], [112, 1, 4], [111, 1, 5], [110, 1, 3], [109, 1, 6], [108, 1, 3], [107, 1, 7], [106, 1, 4],
  [105, 1, 5], [104, 1, 9], [103, 1, 3], [102, 1, 8], [101, 1, 11], [100, 1, 11], [99, 1, 8], [98, 1, 8], [97, 1, 5], [96, 1, 8],
  [96, 9, 19], [95, 1, 8], [94, 1, 8], [93, 1, 11], [92, 1, 10], [92, 11, 21], [91, 1, 15], [90, 1, 10], [90, 11, 20], [89, 27, 30],
];

export const defaultQuranItem = (day: number): MemoItem => {
  const [surah, from, to] = DEFAULT_QURAN_PLAN[Math.max(1, Math.min(30, day)) - 1];
  return { id: `default-q${day}`, day, track: "quran", title: "", titleAr: "", arabic: "", meaning: "", meaningAr: "", source: "", surah, from, to };
};

export function rowToItem(r: any): MemoItem {
  return {
    id: r.id, day: r.day, track: r.track, title: r.title ?? "", titleAr: r.title_ar ?? "", arabic: r.arabic ?? "",
    meaning: r.meaning ?? "", meaningAr: r.meaning_ar ?? "", source: r.source ?? "",
    surah: r.surah ?? undefined, from: r.from_ayah ?? undefined, to: r.to_ayah ?? undefined,
  };
}

/** items for a day+track: the admin's rows when there are any, otherwise the Qur'an default (hadith / matn: nothing) */
export function itemsFor(rows: MemoItem[], day: number, track: Track): MemoItem[] {
  const own = rows.filter((r) => r.day === day && r.track === track);
  if (own.length) return own;
  return track === "quran" ? [defaultQuranItem(day)] : [];
}

/** 0-100 from the reveal engine's 0..1 score; a skipped / unread word is simply not credited */
export const toPercent = (score01: number): number => Math.max(0, Math.min(100, Math.round(score01 * 100)));

export const scoreKey = (day: number) => `ramadan_scores_${RAMADAN_YEAR}_d${day}`;
