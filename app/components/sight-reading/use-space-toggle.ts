"use client";

import { useEffect } from "react";

/** Space toggles start/pause anywhere on the page except inside controls. */
export function useSpaceToggle(
  setRunning: (update: (running: boolean) => boolean) => void,
): void {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (e.code !== "Space") return;
      // Buttons/inputs handle Space themselves; toggling here too would double-fire.
      if (isControl(e.target)) return;
      e.preventDefault();
      setRunning((r) => !r);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setRunning]);
}

export function isControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target.tagName) ||
    target.isContentEditable ||
    target.getAttribute("role") === "slider" ||
    target.getAttribute("role") === "switch"
  );
}
