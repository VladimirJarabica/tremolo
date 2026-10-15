"use client";

import { Pause, Play, RotateCcw, Target } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type {
  NoteMark,
  StripHandle,
} from "@/app/components/sight-reading/note-strip";
import type { OctaveId } from "@/app/utils/note-hit";
import type { GeneratorSettings } from "@/app/utils/sight-reading";
import {
  Field,
  Kbd,
  KeySelect,
  OptionToggle,
  SliderRow,
} from "@/app/components/sight-reading/controls";
import { ElapsedTime } from "@/app/components/sight-reading/elapsed-time";
import { NoteStrip } from "@/app/components/sight-reading/note-strip";
import {
  isControl,
  useSpaceToggle,
} from "@/app/components/sight-reading/use-space-toggle";
import {
  closestNote,
  degreeToNote,
  digitDegree,
  keyToNote,
  matchesPitch,
  OCTAVES,
  octaveRange,
} from "@/app/utils/note-hit";
import { keyTonic, noteName } from "@/app/utils/sight-reading";
import { cn } from "@/lib/utils";

import { useNoteHitSettings } from "./use-note-hit-settings";

/** Half a beat either side of the line counts as "on time". */
const HIT_WINDOW = 0.5;

interface Stats {
  hit: number;
  wrong: number;
  missed: number;
  streak: number;
  bestStreak: number;
}

const EMPTY_STATS: Stats = {
  hit: 0,
  wrong: 0,
  missed: 0,
  streak: 0,
  bestStreak: 0,
};

type Press = { label: string; result: "hit" | "wrong" | "empty" };

export function NoteHit(): React.JSX.Element {
  const [settings, update] = useNoteHitSettings();
  const [running, setRunning] = useState(false);
  // Bumping the run id remounts the strip, restarting it empty.
  const [runId, setRunId] = useState(0);
  const [marks, setMarks] = useState<ReadonlyMap<number, NoteMark>>(new Map());
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);
  const [press, setPress] = useState<Press | null>(null);
  const stripRef = useRef<StripHandle>(null);
  // Mirrors `marks` synchronously: key presses and passing notes are judged
  // between renders, and a note must never be judged twice.
  const marksRef = useRef(new Map<number, NoteMark>());
  const arrowsRef = useRef({ up: false, down: false });
  const runningRef = useRef(running);
  // Digits are degrees of the current key; the listener is registered once.
  const keyRef = useRef(settings.key);

  useEffect(() => {
    keyRef.current = settings.key;
  }, [settings.key]);

  useEffect(() => {
    runningRef.current = running;
    // The Start button keeps focus after a click; drop it so key presses go
    // to the game (and Space doesn't also "click" the button).
    if (running && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [running]);

  useSpaceToggle(setRunning);

  function judge(id: number, mark: NoteMark): void {
    if (marksRef.current.has(id)) return;
    marksRef.current.set(id, mark);
    setMarks(new Map(marksRef.current));
    setStats((s) => {
      if (mark === "hit") {
        const streak = s.streak + 1;
        return {
          ...s,
          hit: s.hit + 1,
          streak,
          bestStreak: Math.max(s.bestStreak, streak),
        };
      }
      return mark === "wrong"
        ? { ...s, wrong: s.wrong + 1, streak: 0 }
        : { ...s, missed: s.missed + 1, streak: 0 };
    });
  }

  function handleRestart(): void {
    marksRef.current.clear();
    setMarks(new Map());
    setStats(EMPTY_STATS);
    setPress(null);
    setRunId((id) => id + 1);
    setRunning(false);
  }

  // `judge` only touches refs and state setters, so the listener can be
  // registered once.
  const judgeRef = useRef(judge);
  useEffect(() => {
    judgeRef.current = judge;
  });

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target)) return;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        // A focused slider uses arrows to change its value.
        if (isControl(e.target)) return;
        // Arrows are modifiers here; don't let them scroll the page.
        e.preventDefault();
        arrowsRef.current[e.key === "ArrowUp" ? "up" : "down"] = true;
        return;
      }
      if (e.repeat || !runningRef.current) return;
      const degree = digitDegree(e.code);
      const played =
        keyToNote({ key: e.key, ...arrowsRef.current }) ??
        (degree === null
          ? null
          : degreeToNote({
              degree,
              key: keyRef.current,
              ...arrowsRef.current,
            }));
      if (played === null) return;
      e.preventDefault();
      const label =
        degree === null
          ? playedLabel(played)
          : `${degree} = ${playedLabel(played)}`;
      const target = closestNote(
        (stripRef.current?.notesNear(HIT_WINDOW) ?? []).filter(
          (n) => !marksRef.current.has(n.id),
        ),
      );
      if (target === null) {
        setPress({ label, result: "empty" });
        return;
      }
      const result = matchesPitch(target.pitch, played) ? "hit" : "wrong";
      judgeRef.current(target.id, result);
      setPress({ label, result });
    }
    function onKeyUp(e: KeyboardEvent): void {
      if (e.key === "ArrowUp") arrowsRef.current.up = false;
      if (e.key === "ArrowDown") arrowsRef.current.down = false;
    }
    // A key released while the window is unfocused never sends keyup.
    function onBlur(): void {
      arrowsRef.current = { up: false, down: false };
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  function toggleOctave(id: OctaveId): void {
    const selected = settings.octaves.includes(id);
    const index = OCTAVES.findIndex((o) => o.id === id);
    const ids = OCTAVES.map((o) => o.id);
    const first = ids.findIndex((o) => settings.octaves.includes(o));
    const last = ids.findLastIndex((o) => settings.octaves.includes(o));
    // The strip needs one continuous range: only its edges can be removed,
    // and adding an octave extends the range up to it.
    if (selected) {
      if (first === last || (index !== first && index !== last)) return;
      update({ octaves: settings.octaves.filter((o) => o !== id) });
      return;
    }
    const from = Math.min(first, index);
    const to = Math.max(last, index);
    update({ octaves: ids.slice(from, to + 1) });
  }

  const strip: GeneratorSettings = {
    ...octaveRange({ ids: settings.octaves, key: settings.key }),
    key: settings.key,
    keyMode: "fixed",
    changeEvery: 16,
    maxKeyFifths: 0,
    accidentalChance: settings.accidentalChance,
    leapChance: 0.3,
    maxLeap: 5,
    noteTypes: ["single"],
  };
  const tonicName = (() => {
    const tonic = keyTonic(settings.key);
    return noteName(tonic.letter, tonic.alter, "german");
  })();
  const judged = stats.hit + stats.wrong + stats.missed;
  const accuracy = judged === 0 ? 0 : Math.round((stats.hit / judged) * 100);

  return (
    <div className="flex h-full flex-col">
      <div className="sticky top-14 z-10 border-b border-border bg-card/60 px-4 py-4 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-gradient p-2 shadow-md shadow-primary/30">
            <Target className="h-5 w-5 text-primary-foreground" />
          </div>
          <div>
            <h2 className="text-lg font-bold leading-tight">Note Hit</h2>
            <p className="text-xs text-muted-foreground">
              Press the note&apos;s key as it crosses the line.
            </p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4">
        <div className="space-y-4">
          <section className="rounded-2xl border border-border bg-card/80 p-4 shadow-sm backdrop-blur-sm">
            <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
              <StatPill label="Hits" value={stats.hit} tone="success" />
              <StatPill label="Wrong" value={stats.wrong} tone="destructive" />
              <StatPill
                label="Missed"
                value={stats.missed}
                tone="destructive"
              />
              <StatPill label="Accuracy" value={`${accuracy} %`} />
              <StatPill
                label="Streak"
                value={`${stats.streak} (best ${stats.bestStreak})`}
              />
            </div>

            <NoteStrip
              key={runId}
              settings={strip}
              tempo={settings.tempo}
              running={running}
              showNames={false}
              naming="german"
              marks={marks}
              handleRef={stripRef}
              onPass={(id) => judgeRef.current(id, "missed")}
              passAfter={HIT_WINDOW}
              leadIn={2}
            />

            <div className="mt-3 flex h-7 items-center justify-center">
              {press !== null && (
                <span
                  className={cn(
                    "rounded-lg px-3 py-1 text-sm font-semibold",
                    press.result === "hit" && "bg-success/15 text-success",
                    press.result === "wrong" &&
                      "bg-destructive/15 text-destructive",
                    press.result === "empty" && "text-muted-foreground",
                  )}
                >
                  {press.label}
                  {press.result === "empty" && " — no note at the line"}
                </span>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="inline-flex items-center gap-2 rounded-xl bg-brand-gradient px-8 py-3 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-all hover:shadow-xl hover:shadow-primary/40 active:scale-[0.98]"
                >
                  {running ? (
                    <>
                      <Pause className="h-4 w-4" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" />
                      Start
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleRestart}
                  title="Restart"
                  aria-label="Restart"
                  className="rounded-xl border border-border p-3 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <ElapsedTime key={runId} running={running} />
              </div>
              <div className="w-72">
                <SliderRow
                  label="Tempo"
                  value={settings.tempo}
                  min={20}
                  max={160}
                  step={5}
                  display={`${settings.tempo} BPM`}
                  onChange={(tempo) => update({ tempo })}
                />
              </div>
            </div>
            <p className="mt-3 text-center text-[0.7rem] leading-relaxed text-muted-foreground">
              <Kbd>c</Kbd> <Kbd>d</Kbd> <Kbd>e</Kbd> <Kbd>f</Kbd> <Kbd>g</Kbd>{" "}
              <Kbd>a</Kbd> <Kbd>h</Kbd> play a note · hold <Kbd>↑</Kbd> to raise
              (↑c = Cis) or <Kbd>↓</Kbd> to lower (↓e = Es) · <Kbd>b</Kbd> = B ·{" "}
              <Kbd>1</Kbd>–<Kbd>7</Kbd> scale degrees of the key ·{" "}
              <Kbd>Space</Kbd> start / pause
            </p>
          </section>

          <section className="mx-auto grid max-w-4xl gap-5 rounded-2xl border border-border bg-card/80 p-4 shadow-sm backdrop-blur-sm sm:grid-cols-2">
            <Field label="Octaves">
              <div className="flex flex-wrap gap-1.5">
                {OCTAVES.map((o) => (
                  <OptionToggle
                    key={o.id}
                    active={settings.octaves.includes(o.id)}
                    onClick={() => toggleOctave(o.id)}
                  >
                    {o.label}
                    <span className="ml-1.5 font-normal opacity-75">
                      {tonicName}
                      {o.octave}–{tonicName}
                      {o.octave + 1}
                    </span>
                  </OptionToggle>
                ))}
              </div>
            </Field>

            <Field label="Key">
              <KeySelect
                value={settings.key}
                naming="german"
                onChange={(key) => update({ key })}
              />
              <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                {[1, 2, 3, 4, 5, 6, 7].map((degree) => (
                  <span
                    key={degree}
                    className="rounded-lg border border-border bg-card px-2 py-1"
                  >
                    <span className="font-mono font-semibold text-foreground">
                      {degree}
                    </span>{" "}
                    {playedLabel(
                      degreeToNote({
                        degree,
                        key: settings.key,
                        up: false,
                        down: false,
                      }),
                    )}
                  </span>
                ))}
              </div>
            </Field>

            <Field label="Semitones">
              <SliderRow
                label="Accidentals"
                value={Math.round(settings.accidentalChance * 100)}
                min={0}
                max={50}
                step={5}
                display={
                  settings.accidentalChance === 0
                    ? "Off"
                    : `${Math.round(settings.accidentalChance * 100)} %`
                }
                onChange={(v) => update({ accidentalChance: v / 100 })}
              />
            </Field>
          </section>
        </div>
      </div>
    </div>
  );
}

function playedLabel(played: { letter: number; alter: number }): string {
  if (played.alter >= -1 && played.alter <= 1) {
    return noteName(played.letter, played.alter as -1 | 0 | 1, "german");
  }
  // ↓B: a double flat, which never appears on the strip.
  return `${played.alter < 0 ? "↓" : "↑"}${noteName(played.letter, played.alter < 0 ? -1 : 1, "german")}`;
}

function StatPill({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone?: "success" | "destructive";
}): React.JSX.Element {
  return (
    <span className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground">
      {label}{" "}
      <span
        className={cn(
          "font-mono font-semibold tabular-nums text-foreground",
          tone === "success" && "text-success",
          tone === "destructive" && "text-destructive",
        )}
      >
        {value}
      </span>
    </span>
  );
}

/** Letters typed here are text, not notes; buttons and sliders don't care. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.isContentEditable
  );
}
