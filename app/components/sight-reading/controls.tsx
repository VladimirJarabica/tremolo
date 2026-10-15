import type { Key, Naming } from "@/app/utils/sight-reading";
import { Slider } from "@/components/ui/slider";
import { KEY_FIFTHS, keyName } from "@/app/utils/sight-reading";
import { cn } from "@/lib/utils";

/** Settings-panel building blocks shared by the strip-based trainers. */

export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div>
      <h3 className="mb-2.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </h3>
      {children}
    </div>
  );
}

export function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3">
      <span className="w-24 shrink-0 text-sm text-muted-foreground">{label}</span>
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => onChange(v[0] ?? value)}
        aria-label={label}
        className="flex-1"
      />
      <span className="min-w-[5rem] text-right font-mono text-xs tabular-nums text-muted-foreground">
        {display}
      </span>
    </div>
  );
}

export function OptionToggle({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-lg border px-3 py-1.5 text-sm font-semibold transition-all active:scale-95",
        active
          ? "border-transparent bg-brand-gradient text-primary-foreground shadow-sm shadow-primary/30"
          : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <kbd className="rounded border border-border bg-muted px-1 py-px font-mono text-[0.65rem] text-foreground">
      {children}
    </kbd>
  );
}

export const SELECT_CLASS =
  "cursor-pointer rounded-xl border border-border bg-card/80 px-3 py-2 text-sm text-secondary-foreground shadow-sm transition-all focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20";

export function KeySelect({
  value,
  naming,
  onChange,
}: {
  value: Key;
  naming: Naming;
  onChange: (key: Key) => void;
}): React.JSX.Element {
  return (
    <select
      aria-label="Key"
      value={`${value.fifths}:${value.mode}`}
      onChange={(e) => {
        const [fifths, mode] = e.target.value.split(":");
        onChange({ fifths: Number(fifths), mode: mode === "minor" ? "minor" : "major" });
      }}
      className={SELECT_CLASS}
    >
      {(["major", "minor"] as const).map((mode) => (
        <optgroup key={mode} label={mode === "major" ? "Major" : "Minor"}>
          {KEY_FIFTHS.map((fifths) => (
            <option key={fifths} value={`${fifths}:${mode}`}>
              {keyName({ fifths, mode }, naming)}
              {fifths === 0 ? "" : ` (${Math.abs(fifths)}${fifths > 0 ? "♯" : "♭"})`}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
