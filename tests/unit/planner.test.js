import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { todayInTimezone } from "@/lib/planner";

describe("todayInTimezone", () => {
  beforeEach(() => {
    // Midnight UTC on 2026-01-15: still Jan 14 in Dhaka-negative offsets
    // aside, and importantly still "yesterday evening" for US/Pacific,
    // which is exactly the evening-vs-next-day distinction the PRD asks
    // for (section 7: "explicitly distinguish the start of a calendar day
    // from the preceding evening").
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-15T02:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("resolves to the correct local calendar date per IANA timezone", () => {
    // 02:00 UTC = 08:00 in Asia/Dhaka (UTC+6) -> same day, Jan 15.
    expect(todayInTimezone("Asia/Dhaka")).toBe("2026-01-15");
    // 02:00 UTC = 18:00 the previous day in America/Los_Angeles (UTC-8 in
    // January, standard time, not DST) -> Jan 14, the "preceding evening".
    expect(todayInTimezone("America/Los_Angeles")).toBe("2026-01-14");
  });

  it("is daylight-saving aware (Europe/Berlin CET vs CEST)", () => {
    // Mid-January: Germany is on CET (UTC+1). 23:30 UTC on the 14th -> 00:30 on the 15th in Berlin.
    vi.setSystemTime(new Date("2026-01-14T23:30:00Z"));
    expect(todayInTimezone("Europe/Berlin")).toBe("2026-01-15");

    // Mid-July: Germany is on CEST (UTC+2). 22:30 UTC on the 14th -> 00:30 on the 15th in Berlin,
    // one hour earlier than the CET case above would need, proving the DST offset is applied.
    vi.setSystemTime(new Date("2026-07-14T22:30:00Z"));
    expect(todayInTimezone("Europe/Berlin")).toBe("2026-07-15");
    vi.setSystemTime(new Date("2026-07-14T21:30:00Z"));
    expect(todayInTimezone("Europe/Berlin")).toBe("2026-07-14");
  });

  it("falls back to UTC when no timezone is given", () => {
    expect(todayInTimezone(undefined)).toBe("2026-01-15");
  });
});
