import { describe, it, expect } from "vitest";

import {
  closestNote,
  degreeToNote,
  digitDegree,
  keyToNote,
  matchesPitch,
  octaveRange,
} from "./note-hit";
import { stepOf } from "./sight-reading";

describe("octaveRange", () => {
  const cMajor = { fifths: 0, mode: "major" as const };

  it("spans C to the next C for one octave of C major", () => {
    expect(octaveRange({ ids: ["middle"], key: cMajor })).toEqual({
      low: stepOf(0, 4),
      high: stepOf(0, 5),
    });
  });

  it("spans tonic to tonic in other keys (F dur, a mol)", () => {
    expect(octaveRange({ ids: ["middle"], key: { fifths: -1, mode: "major" } })).toEqual({
      low: stepOf(3, 4),
      high: stepOf(3, 5),
    });
    expect(octaveRange({ ids: ["low"], key: { fifths: 0, mode: "minor" } })).toEqual({
      low: stepOf(5, 3),
      high: stepOf(5, 4),
    });
  });

  it("fills the gap between low and high", () => {
    expect(octaveRange({ ids: ["high", "low"], key: cMajor })).toEqual({
      low: stepOf(0, 3),
      high: stepOf(0, 6),
    });
  });

  it("falls back to the middle octave when nothing is selected", () => {
    expect(octaveRange({ ids: [], key: cMajor })).toEqual(
      octaveRange({ ids: ["middle"], key: cMajor }),
    );
  });
});

describe("keyToNote", () => {
  it("maps letters in German naming", () => {
    expect(keyToNote({ key: "h", up: false, down: false })).toEqual({ letter: 6, alter: 0 });
    expect(keyToNote({ key: "B", up: false, down: false })).toEqual({ letter: 6, alter: -1 });
  });

  it("raises with ↑ and lowers with ↓", () => {
    expect(keyToNote({ key: "c", up: true, down: false })).toEqual({ letter: 0, alter: 1 });
    expect(keyToNote({ key: "e", up: false, down: true })).toEqual({ letter: 2, alter: -1 });
    expect(keyToNote({ key: "g", up: true, down: true })).toEqual({ letter: 4, alter: 0 });
  });

  it("ignores unrelated keys", () => {
    expect(keyToNote({ key: "x", up: false, down: false })).toBeNull();
    expect(keyToNote({ key: "ArrowUp", up: true, down: false })).toBeNull();
  });
});

describe("matchesPitch", () => {
  const cSharp5 = { step: stepOf(0, 5), alter: 1 as const };

  it("matches regardless of octave", () => {
    expect(matchesPitch({ step: stepOf(2, 3), alter: 0 }, { letter: 2, alter: 0 })).toBe(true);
  });

  it("accepts enharmonic spellings", () => {
    expect(matchesPitch(cSharp5, { letter: 0, alter: 1 })).toBe(true);
    expect(matchesPitch(cSharp5, { letter: 1, alter: -1 })).toBe(true);
    expect(matchesPitch({ step: stepOf(6, 4), alter: -1 }, { letter: 5, alter: 1 })).toBe(true);
  });

  it("rejects a natural for an altered note", () => {
    expect(matchesPitch(cSharp5, { letter: 0, alter: 0 })).toBe(false);
  });
});

describe("closestNote", () => {
  it("picks the smallest absolute distance", () => {
    expect(
      closestNote([
        { id: 1, distance: -0.4 },
        { id: 2, distance: 0.2 },
        { id: 3, distance: 0.45 },
      ])?.id,
    ).toBe(2);
  });

  it("returns null for no candidates", () => {
    expect(closestNote([])).toBeNull();
  });
});

describe("digitDegree", () => {
  it("reads the top row and the numpad", () => {
    expect(digitDegree("Digit1")).toBe(1);
    expect(digitDegree("Numpad7")).toBe(7);
  });

  it("treats 8 as the tonic", () => {
    expect(digitDegree("Digit8")).toBe(1);
  });

  it("ignores other keys", () => {
    expect(digitDegree("Digit9")).toBeNull();
    expect(digitDegree("Digit0")).toBeNull();
    expect(digitDegree("KeyC")).toBeNull();
  });
});

describe("degreeToNote", () => {
  const plain = { up: false, down: false };

  it("maps degrees of C major to C D E F G A H", () => {
    const key = { fifths: 0, mode: "major" as const };
    expect([1, 2, 3, 4, 5, 6, 7].map((degree) => degreeToNote({ degree, key, ...plain }))).toEqual(
      [0, 1, 2, 3, 4, 5, 6].map((letter) => ({ letter, alter: 0 })),
    );
  });

  it("follows the key signature (F major: 4 = B)", () => {
    const key = { fifths: -1, mode: "major" as const };
    expect(degreeToNote({ degree: 1, key, ...plain })).toEqual({ letter: 3, alter: 0 });
    expect(degreeToNote({ degree: 4, key, ...plain })).toEqual({ letter: 6, alter: -1 });
  });

  it("starts minor keys on their own tonic (A minor: 1 = A, 3 = C)", () => {
    const key = { fifths: 0, mode: "minor" as const };
    expect(degreeToNote({ degree: 1, key, ...plain })).toEqual({ letter: 5, alter: 0 });
    expect(degreeToNote({ degree: 3, key, ...plain })).toEqual({ letter: 0, alter: 0 });
  });

  it("alters with arrows (D major: ↓3 = F)", () => {
    const key = { fifths: 2, mode: "major" as const };
    expect(degreeToNote({ degree: 3, key, up: false, down: true })).toEqual({
      letter: 3,
      alter: 0,
    });
  });
});
