import { describe, expect, it } from "vitest";
import { buildWords, initialState } from "./revealEngine";
import { gradeAgainstAyahs } from "./revealGrading";

describe("gradeAgainstAyahs", () => {
  it("does not shift a short recognition result and falsely mark unrecited words correct", () => {
    const ayahs = [{ text: "الحمد لله رب العالمين", numberInSurah: 2, surah: { number: 1 } }];
    const words = buildWords([{ n: 2, text: "الحمد لله" }]).map((w) => ({ ...w, surah: 1 }));
    const state = initialState(words.length);
    state.status[0] = "ok";
    state.status[1] = "ok";
    const result = gradeAgainstAyahs(ayahs, words, state);

    expect(result.words.map((w) => w.grade)).toEqual(["ok", "ok", "missed", "missed"]);
  });

  it("only applies the four-word offset for an actual Bismillah prefix", () => {
    const ayahs = [{ text: "بسم الله الرحمن الرحيم الحمد لله", numberInSurah: 1, surah: { number: 2 } }];
    const words = buildWords([{ n: 1, text: "الحمد لله" }]).map((w) => ({ ...w, surah: 2 }));
    const state = initialState(words.length);
    state.status[0] = "ok";
    state.status[1] = "close";
    state.heard[0] = "الحمد";
    state.heard[1] = "لله";
    const result = gradeAgainstAyahs(ayahs, words, state);

    expect(result.words.map((w) => w.grade)).toEqual(["missed", "missed", "missed", "missed", "ok", "close"]);
    expect(result.heard).toEqual(["", "", "", "", "الحمد", "لله"]);
  });

  it("keeps one-to-one word positions when the engine and reference counts match", () => {
    const ayahs = [{ text: "الحمد لله", numberInSurah: 1, surah: { number: 1 } }];
    const words = buildWords([{ n: 1, text: "الحمد لله" }]).map((w) => ({ ...w, surah: 1 }));
    const state = initialState(words.length);
    state.status[0] = "wrong";
    state.heard[0] = "الثمد";
    state.status[1] = "ok";
    const result = gradeAgainstAyahs(ayahs, words, state);

    expect(result.words.map((w) => w.grade)).toEqual(["wrong", "ok"]);
    expect(result.words[0].heard).toBe("الثمد");
  });
});
