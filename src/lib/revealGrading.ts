// src/lib/revealGrading.ts
// Pure helper: maps the live Read & Reveal word states to the exact reference-word
// sequence saved by Daily Hifdh. Never stretch a short recognition result across
// the whole ayah: doing so can mark words the student never recited as correct.
import { refTokens, type WordResult } from "./recitationCompare";
import type { RevealState, RevealStatus, RevealWord } from "./revealEngine";
import { soundKey } from "./quranCheck";

export interface RevealAyah { text: string; numberInSurah: number; surah: { number: number } }

const BISMILLAH = ["بسم", "الله", "الرحمن", "الرحيم"].map(soundKey);

function isOmittedBismillahPrefix(ref: string[], engineCount: number): boolean {
  return ref.length - engineCount === BISMILLAH.length
    && BISMILLAH.every((key, i) => soundKey(ref[i]) === key);
}

/**
 * Map engine words to the actual reference sequence, ayah by ayah.
 * A four-word Bismillah prefix may be absent from the reveal engine on a
 * non-Fatiha opening; that is the only permitted offset. Any other mismatch
 * is treated conservatively: unmatched reference words remain unrecited.
 */
export function gradeAgainstAyahs(
  ayahs: RevealAyah[],
  words: RevealWord[],
  s: RevealState,
): { words: WordResult[]; heard: string[] } {
  const byAyah = new Map<string, number[]>();
  words.forEach((w, i) => {
    const k = `${w.surah ?? ayahs[0]?.surah.number ?? 0}:${w.ayah}`;
    const a = byAyah.get(k);
    if (a) a.push(i); else byAyah.set(k, [i]);
  });

  const out: WordResult[] = [];
  const heard: string[] = [];
  for (const ay of ayahs) {
    const ref = refTokens(ay.text);
    const eng = byAyah.get(`${ay.surah.number}:${ay.numberInSurah}`) ?? [];
    const offset = isOmittedBismillahPrefix(ref, eng.length) ? BISMILLAH.length : 0;

    ref.forEach((word, i) => {
      const engineIndex = i < offset ? null : (eng[i - offset] ?? null);
      const st: RevealStatus = engineIndex === null ? "missed" : (s.status[engineIndex] ?? "pending");
      const grade = st === "ok" ? "ok" : st === "close" ? "close" : st === "wrong" ? "wrong" : "missed";
      const h = engineIndex === null ? null : s.heard[engineIndex];
      out.push({
        word,
        grade,
        status: grade === "ok" ? "correct" : "missing",
        credit: grade === "ok" ? 1 : grade === "close" ? 0.5 : 0,
        ...(h && grade !== "ok" ? { heard: h } : {}),
        ...(h && grade === "ok" ? { heardAs: h } : {}),
      });
      heard.push(h ?? "");
    });
  }
  return { words: out, heard };
}
