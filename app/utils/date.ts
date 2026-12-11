// "d. MMM yyyy" (e.g. "5. Dec 2026") in a FIXED locale and timezone.
//
// Why not date-fns `format`: it renders in the runtime's local timezone
// (the installed date-fns@4.1.0 has no working `timeZone` option), so the
// ISR-prerendered HTML (server timezone, e.g. UTC on Vercel) and the
// browser's first client render would produce different strings for dates
// near midnight → hydration mismatches. A fixed Europe/Bratislava
// Intl.DateTimeFormat is deterministic on both sides.

const formatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Bratislava",
});

export function formatSheetDate(date: Date): string {
  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPart["type"]): string =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}. ${get("month")} ${get("year")}`;
}
