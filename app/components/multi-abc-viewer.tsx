"use client";

import "abcjs/abcjs-audio.css";

import { BarsPerLineSlider } from "@/app/components/bars-per-line-slider";
import { calculateBarsPerLine, wrapBars } from "@/app/utils/abc-wrap";
import type { SheetDetail } from "@/be/sheet/get-sheet-by-slug";
import abcjs from "abcjs";
import { useEffect, useMemo, useRef, useState } from "react";
import { getAbcNotationFromSheet } from "../utils/abc-notation";

function getAbcTune(
  sheet: SheetDetail,
  index: number,
  transpose: number,
  barsPerLine: number,
) {
  const notation = getAbcNotationFromSheet(sheet, { index, hideSource: true });
  return wrapBars(notation, barsPerLine);
}

export function MultiAbcViewer({
  items,
}: {
  items: Array<{ sheet: SheetDetail; transpose: number }>;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const [isAutomatic, setIsAutomatic] = useState(true);
  const [manualBarsPerLine, setManualBarsPerLine] = useState(4);

  const containerIds = useMemo(
    () => items.map((_, index) => `abc-tune-${index}`),
    [items],
  );

  const barsPerLine = isAutomatic
    ? calculateBarsPerLine(containerWidth)
    : manualBarsPerLine;

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width !== undefined && width > 0) {
        setContainerWidth(Math.floor(width));
      }
    });

    observer.observe(containerRef.current);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (items.length === 0 || containerWidth === 0) {
      return;
    }

    items.forEach((item, index) => {
      const element = document.getElementById(containerIds[index]);
      if (element === null) {
        return;
      }

      const tuneString = getAbcTune(item.sheet, 1, item.transpose, barsPerLine);
      abcjs.renderAbc(containerIds[index], tuneString, {
        responsive: "resize",
        visualTranspose: item.transpose,
      });
    });
  }, [containerIds, items, containerWidth, barsPerLine]);

  const handleSliderChange = (automatic: boolean, manualValue: number) => {
    setIsAutomatic(automatic);
    setManualBarsPerLine(manualValue);
  };

  if (items.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        No sheets to display
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Controls */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3 print:hidden">
        <BarsPerLineSlider value={barsPerLine} onChange={handleSliderChange} />
        <button
          onClick={() => window.print()}
          className="rounded-md border border-input bg-card px-3 py-1.5 text-sm font-medium text-secondary-foreground hover:bg-muted"
        >
          Print
        </button>
      </div>

      {/* Sheet music */}
      <div
        ref={containerRef}
        className="abc-container min-h-0 flex-1 overflow-auto rounded-lg bg-card p-4 print:overflow-visible print:bg-transparent"
      >
        {containerIds.map((id) => (
          <div key={id} id={id} className="mb-6 last:mb-0" />
        ))}
      </div>
    </div>
  );
}
