import { describe, expect, it } from "vitest";

import { formatSheetDate } from "./date";

describe("formatSheetDate", () => {
  it("formats as d. MMM yyyy", () => {
    expect(formatSheetDate(new Date("2026-12-05T12:00:00Z"))).toBe(
      "5. Dec 2026",
    );
  });

  it("uses the fixed Europe/Bratislava timezone, independent of the runtime's", () => {
    // 23:30Z is already the next day in Bratislava (UTC+1) — the output must
    // not depend on the machine running this test.
    expect(formatSheetDate(new Date("2026-12-11T23:30:00Z"))).toBe(
      "12. Dec 2026",
    );
    // ...and 00:30Z is still the same calendar day in Bratislava (UTC+1).
    expect(formatSheetDate(new Date("2026-12-12T00:30:00Z"))).toBe(
      "12. Dec 2026",
    );
    expect(formatSheetDate(new Date("2026-12-11T00:30:00Z"))).toBe(
      "11. Dec 2026",
    );
  });
});
