import { describe, expect, it } from "vitest";
import { countdownParts, generateSessions, sessionStates } from "./readingClass";

describe("generateSessions", () => {
  it("creates 12 sessions on chosen weekdays in Lagos time", () => {
    const s = generateSessions({ firstDate: "2027-01-08", weekdays: [1, 3, 5], time: "20:00", durationMinutes: 45 });
    expect(s).toHaveLength(12);
    expect(s[0].starts_at).toBe("2027-01-08T19:00:00.000Z"); // Fri 20:00 WAT
    expect(s[1].starts_at).toBe("2027-01-11T19:00:00.000Z"); // Mon
    expect(s[2].starts_at).toBe("2027-01-13T19:00:00.000Z"); // Wed
    expect(s[11].session_number).toBe(12);
  });
  it("returns nothing for bad input", () => {
    expect(generateSessions({ firstDate: "x", weekdays: [1], time: "20:00", durationMinutes: 45 })).toEqual([]);
    expect(generateSessions({ firstDate: "2027-01-08", weekdays: [], time: "20:00", durationMinutes: 45 })).toEqual([]);
  });
});

describe("sessionStates", () => {
  it("marks done, live, next, upcoming", () => {
    const base = Date.parse("2027-01-10T12:00:00Z");
    const mk = (offMin: number) => ({ starts_at: new Date(base + offMin * 60000).toISOString(), duration_minutes: 45 });
    expect(sessionStates([mk(-120), mk(-10), mk(60), mk(120)], base)).toEqual(["done", "live", "upcoming", "upcoming"]);
    expect(sessionStates([mk(-120), mk(60), mk(120)], base)).toEqual(["done", "next", "upcoming"]);
  });
});

describe("countdownParts", () => {
  it("splits milliseconds", () => {
    expect(countdownParts(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000)).toEqual({ d: 2, h: 3, m: 4, s: 5 });
    expect(countdownParts(-5)).toEqual({ d: 0, h: 0, m: 0, s: 0 });
  });
});
