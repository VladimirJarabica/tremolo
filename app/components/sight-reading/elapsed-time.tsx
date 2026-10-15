"use client";

import { Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * Practice time: counts only while `running`, so pauses don't add up.
 * Remount (change `key`) to reset it, e.g. together with the strip.
 */
export function ElapsedTime({ running }: { running: boolean }): React.JSX.Element {
  const [ms, setMs] = useState(0);
  // Time from finished running spans; the live span is added on top.
  const doneRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    const start = performance.now();
    const id = setInterval(() => {
      setMs(doneRef.current + performance.now() - start);
    }, 250);
    return () => {
      clearInterval(id);
      doneRef.current += performance.now() - start;
      setMs(doneRef.current);
    };
  }, [running]);

  return (
    <span
      className="inline-flex items-center gap-1.5 font-mono text-sm tabular-nums text-muted-foreground"
      title="Practice time"
      aria-label="Practice time"
    >
      <Timer className="h-4 w-4" />
      {formatDuration(ms)}
    </span>
  );
}

/** "m:ss", or "h:mm:ss" from an hour on. */
function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  if (hours === 0) return `${minutes}:${seconds}`;
  return `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`;
}
