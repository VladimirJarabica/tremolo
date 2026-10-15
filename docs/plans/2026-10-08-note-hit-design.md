# Note Hit — Design

Date: 2026-10-08

## Overview

A game page (`/note-hit`) built on the sight-reading strip: single notes
scroll towards the dashed line and the user presses the matching key on the
computer keyboard as each note crosses it. No note names on the strip.

## Rules

- **Notes:** single notes only (no dyads/chords), one fixed key, no key changes.
- **Octaves:** Low / Middle / High span tonic to tonic of the selected key,
  with the tonic in octave 3 / 4 / 5 (C dur: C4–C5, F dur: F4–F5); multi-select. The
  range must be continuous, so selecting Low + High fills in Middle and only
  edge octaves can be deselected.
- **Keys:** `C D E F G A H` (German/Slovak naming). The octave does not matter.
- **Semitones:** ↑ / ↓ work as modifiers, like Shift: hold ↑ and press C →
  Cis, hold ↓ and press E → Es. Enharmonic spellings both count (↑C = ↓D).
  `B` is a one-key shortcut for B (= ↓H), matching Slovak naming.
- **Scale degrees:** digits `1`–`7` are degrees of the selected key, spelled
  by its signature (F dur: 1 = F, 4 = B; a mol: 1 = A). `8` = 1. Arrows alter
  them like letters. Read from `KeyboardEvent.code`, because the Slovak/Czech
  layout types ľ š č … on the unshifted top row.
- **Key:** any major/minor key up to 6 ♯/♭ (default C dur); the strip shows
  its key signature.
- **Accidentals:** optional, a probability slider (default off).
- **Timing:** a press belongs to the closest not-yet-judged note within
  ±½ beat of the line. Right note → hit (green), wrong note → wrong (red).
  A note that passes ½ beat beyond the line unjudged → missed (red, faded).
  A press with no note in the window is shown but not counted.
- Wrong/missed notes reveal their name under the strip.
- Stats: hits, wrong, missed, accuracy, streak (best).

## Reuse

- `NoteStrip` gained optional interactive props: `handleRef.notesNear()`,
  `onPass`, `marks`, `showKey`. Its height now grows for low ranges.
- Settings controls (`Field`, `SliderRow`, `OptionToggle`, `Kbd`) and the
  Space-to-start hook moved to shared files under `components/sight-reading/`.
- Pure logic lives in `app/utils/note-hit.ts` (tested).

## Later

- On-screen key buttons for touch devices (no physical keyboard).
- MIDI keyboard input.
