"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";

import type { OctaveId } from "@/app/utils/note-hit";
import type { Key } from "@/app/utils/sight-reading";

export interface NoteHitSettings {
  tempo: number;
  octaves: OctaveId[];
  /** 0–1 probability of a ♯/♭ note (answered with ↑/↓ + letter). */
  accidentalChance: number;
  /** Key of the strip; digits 1–7 are its scale degrees. */
  key: Key;
}

const DEFAULTS: NoteHitSettings = {
  tempo: 40,
  octaves: ["middle"],
  accidentalChance: 0,
  key: { fifths: 0, mode: "major" },
};

// Each field falls back to its default on its own, so one stale/invalid value
// in storage doesn't throw away the rest of the user's setup.
const storedSchema = z.object({
  tempo: z.number().min(20).max(240).catch(DEFAULTS.tempo),
  octaves: z
    .array(z.enum(["low", "middle", "high"]))
    .min(1)
    .catch(DEFAULTS.octaves),
  accidentalChance: z.number().min(0).max(1).catch(DEFAULTS.accidentalChance),
  key: z
    .object({
      fifths: z.number().int().min(-6).max(6),
      mode: z.enum(["major", "minor"]),
    })
    .catch(DEFAULTS.key),
});

const STORAGE_KEY = "tremolo:note-hit:settings";

/**
 * Same external-store approach as the sight-reading settings: the server
 * snapshot is the defaults, so hydration never mismatches.
 */
const store = {
  value: DEFAULTS,
  initialized: false,
  listeners: new Set<() => void>(),
};

function readStored(): NoteHitSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return DEFAULTS;
    const parsed = storedSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

function getSnapshot(): NoteHitSettings {
  if (!store.initialized && typeof window !== "undefined") {
    store.initialized = true;
    store.value = readStored();
  }
  return store.value;
}

function subscribe(listener: () => void): () => void {
  store.listeners.add(listener);
  return () => {
    store.listeners.delete(listener);
  };
}

function update(patch: Partial<NoteHitSettings>): void {
  store.value = { ...store.value, ...patch };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store.value));
  } catch {
    // Storage unavailable (private mode, quota) — settings still apply in-session.
  }
  store.listeners.forEach((listener) => listener());
}

export function useNoteHitSettings(): [
  NoteHitSettings,
  (patch: Partial<NoteHitSettings>) => void,
] {
  const settings = useSyncExternalStore(subscribe, getSnapshot, () => DEFAULTS);
  return [settings, update];
}
