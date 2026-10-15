/**
 * Pure logic for the note-hit game: keyboard → pitch mapping, pitch matching
 * and picking which strip note a key press belongs to.
 */

import type { Alter, Key, Pitch } from "./sight-reading";
import { keyAlter, keyTonic, letterOf, stepOf } from "./sight-reading";

export type OctaveId = "low" | "middle" | "high";

/**
 * Each octave spans the key's tonic to the next one (C dur: C4–C5, F dur:
 * F4–F5), so degrees 1–8 line up with one octave. `octave` is the tonic's.
 */
export const OCTAVES = [
  { id: "low", label: "Low", octave: 3 },
  { id: "middle", label: "Middle", octave: 4 },
  { id: "high", label: "High", octave: 5 },
] satisfies { id: OctaveId; label: string; octave: number }[];

/**
 * Strip range covering the selected octaves. A gap (low + high) is filled in,
 * since the melody moves stepwise through one continuous range.
 */
export function octaveRange({
  ids,
  key,
}: {
  ids: readonly OctaveId[];
  key: Key;
}): { low: number; high: number } {
  const tonic = keyTonic(key).letter;
  const octaves = OCTAVES.filter((o) => ids.includes(o.id)).map((o) => o.octave);
  const lowest = octaves.length > 0 ? Math.min(...octaves) : 4;
  const highest = octaves.length > 0 ? Math.max(...octaves) : 4;
  return { low: stepOf(tonic, lowest), high: stepOf(tonic, highest + 1) };
}

/**
 * Letter keys in German/Slovak naming: H is B natural, B is B♭ — so "B" is a
 * one-key shortcut for ↓H, matching how the note is called.
 */
const KEY_NOTES = {
  c: { letter: 0, alter: 0 },
  d: { letter: 1, alter: 0 },
  e: { letter: 2, alter: 0 },
  f: { letter: 3, alter: 0 },
  g: { letter: 4, alter: 0 },
  a: { letter: 5, alter: 0 },
  h: { letter: 6, alter: 0 },
  b: { letter: 6, alter: -1 },
} satisfies Record<string, { letter: number; alter: Alter }>;

/**
 * The note a key press means. A held ↑ raises and ↓ lowers it by a semitone
 * (↑C = C♯); holding both cancels out. Returns `null` for unrelated keys.
 */
export function keyToNote({
  key,
  up,
  down,
}: {
  key: string;
  up: boolean;
  down: boolean;
}): { letter: number; alter: number } | null {
  const base = KEY_NOTES[key.toLowerCase() as keyof typeof KEY_NOTES];
  if (base === undefined) return null;
  return { letter: base.letter, alter: base.alter + (up ? 1 : 0) - (down ? 1 : 0) };
}

/**
 * Scale degree from a physical digit key (top row or numpad). Uses `code`, not
 * `key`: on Slovak/Czech layouts the unshifted top row types ľ š č …, not
 * digits. 8 is the tonic an octave up, so it counts as 1.
 */
export function digitDegree(code: string): number | null {
  const match = /^(?:Digit|Numpad)([1-8])$/.exec(code);
  if (match === null) return null;
  const digit = Number(match[1]);
  return digit === 8 ? 1 : digit;
}

/**
 * The note on a scale degree of `key` (1 = tonic), spelled by its signature:
 * 4 in F major is B♭, 1 in A minor is A. ↑ / ↓ alter it like with letters.
 */
export function degreeToNote({
  degree,
  key,
  up,
  down,
}: {
  degree: number;
  key: Key;
  up: boolean;
  down: boolean;
}): { letter: number; alter: number } {
  const letter = letterOf(keyTonic(key).letter + degree - 1);
  return {
    letter,
    alter: keyAlter(key.fifths, letter) + (up ? 1 : 0) - (down ? 1 : 0),
  };
}

const LETTER_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

const pitchClass = (letter: number, alter: number): number =>
  (((LETTER_SEMITONES[letter]! + alter) % 12) + 12) % 12;

/**
 * Octave-agnostic, enharmonic comparison: ↓D counts for C♯ just like ↑C, since
 * both are the same key on the instrument.
 */
export function matchesPitch(
  pitch: Pitch,
  played: { letter: number; alter: number },
): boolean {
  return (
    pitchClass(letterOf(pitch.step), pitch.alter) ===
    pitchClass(played.letter, played.alter)
  );
}

/** The candidate closest to the line, or `null` when there is none. */
export function closestNote<T extends { distance: number }>(
  candidates: readonly T[],
): T | null {
  return candidates.reduce<T | null>(
    (best, c) =>
      best === null || Math.abs(c.distance) < Math.abs(best.distance) ? c : best,
    null,
  );
}
