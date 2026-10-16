/**
 * The product window's dates on the phone: the kit's date sheet rules (min / max, the hour and
 * minute step) and the editor's own rules (the promotion's last day, the scheduled release), plus
 * the catalogue's "Partager dans une communauté" link.
 */
import { describe, expect, it } from "@jest/globals";

import {
  clockOf,
  dayInRange,
  dayOpen,
  hourOpen,
  localDateTime,
  localDay,
  minuteSlots,
  monthOpen,
  slotOpen,
  splitDateTime,
  withTime,
} from "@/components/ui/calendar";

import {
  promoEndsOf,
  promoQuick,
  RELEASE_STEP,
  releaseBounds,
  releaseCheck,
  releaseIso,
  releaseQuick,
  releaseTextOf,
  shareInCommunityHref,
} from "../logic";

describe("the date sheet's bounds", () => {
  it("keeps a day between min and max, both kept, either missing", () => {
    expect(dayInRange("2026-10-16", "2026-10-16", "2026-10-20")).toBe(true);
    expect(dayInRange("2026-10-20", "2026-10-16", "2026-10-20")).toBe(true);
    expect(dayInRange("2026-10-15", "2026-10-16")).toBe(false);
    expect(dayInRange("2026-10-21", null, "2026-10-20")).toBe(false);
    expect(dayInRange("1999-01-01")).toBe(true);
  });

  it("reads a bound with a time by its day", () => {
    expect(dayInRange("2026-10-16", "2026-10-16T23:00")).toBe(true);
    expect(dayInRange("2026-10-15", "2026-10-16T00:10")).toBe(false);
  });

  it("closes the month arrows past the bounds (a day up to today: no next month)", () => {
    // October 2026, today the 16th: the old rule, max = today
    expect(monthOpen(2026, 9, 1, undefined, "2026-10-16")).toBe(false);
    expect(monthOpen(2026, 9, -1, undefined, "2026-10-16")).toBe(true);
    // future days from today: no month before, every month after
    expect(monthOpen(2026, 9, -1, "2026-10-16")).toBe(false);
    expect(monthOpen(2026, 9, 1, "2026-10-16")).toBe(true);
    // a year ahead at most
    expect(monthOpen(2027, 8, 1, "2026-10-16", "2027-10-16T10:00")).toBe(true);
    expect(monthOpen(2027, 9, 1, "2026-10-16", "2027-10-16T10:00")).toBe(false);
    // across a year
    expect(monthOpen(2026, 11, 1, "2026-12-31")).toBe(true);
    expect(monthOpen(2027, 0, -1, "2026-12-31")).toBe(true);
    expect(monthOpen(2027, 0, -1, "2027-01-01")).toBe(false);
  });
});

describe("the date sheet's times", () => {
  it("offers the minutes of a step", () => {
    expect(minuteSlots(15)).toEqual([0, 15, 30, 45]);
    expect(minuteSlots(5)).toHaveLength(12);
    expect(minuteSlots(60)).toEqual([0]);
    expect(minuteSlots(0)).toHaveLength(60);
    expect(minuteSlots(90)).toEqual([0]);
  });

  it("writes and reads a moment the website's way", () => {
    expect(withTime("2026-10-20", 9, 5)).toBe("2026-10-20T09:05");
    expect(clockOf(14, 30)).toBe("14:30");
    expect(splitDateTime("2026-10-20T14:30")).toEqual({ day: "2026-10-20", hour: 14, minute: 30 });
    expect(splitDateTime("2026-10-20 14:30")).toEqual({ day: "2026-10-20", hour: 14, minute: 30 });
    expect(splitDateTime("2026-10-20")).toEqual({ day: "2026-10-20", hour: null, minute: null });
    expect(splitDateTime("2026-02-30")).toBeNull();
    expect(splitDateTime("2026-10-20 24:00")).toBeNull();
    expect(splitDateTime("20/10/2026")).toBeNull();
    expect(splitDateTime("")).toBeNull();
    expect(splitDateTime(null)).toBeNull();
  });

  it("opens only the moments between min and max", () => {
    const min = "2026-10-16T14:20";
    expect(slotOpen("2026-10-16", 14, 15, min)).toBe(false);
    expect(slotOpen("2026-10-16", 14, 30, min)).toBe(true);
    expect(slotOpen("2026-10-17", 0, 0, min)).toBe(true);
    expect(slotOpen("2026-10-16", 23, 59, null, "2026-10-16")).toBe(true);
    expect(slotOpen("2026-10-16", 0, 0, "2026-10-16")).toBe(true);
    expect(slotOpen("2026-10-20", 10, 30, null, "2026-10-20 10:15")).toBe(false);
    expect(hourOpen("2026-10-16", 14, 15, min)).toBe(true);
    expect(hourOpen("2026-10-16", 13, 15, min)).toBe(false);
  });

  it("closes a day that has no open time left", () => {
    expect(dayOpen("2026-10-16", "2026-10-16T23:50", undefined, 15)).toBe(false);
    expect(dayOpen("2026-10-16", "2026-10-16T23:40", undefined, 15)).toBe(true);
    expect(dayOpen("2026-10-17", "2026-10-16T23:50", undefined, 15)).toBe(true);
    // without a time sheet, the day itself counts
    expect(dayOpen("2026-10-16", "2026-10-16T23:50")).toBe(true);
    expect(dayOpen("2026-10-15", "2026-10-16")).toBe(false);
  });

  it("reads the phone's clock", () => {
    const at = new Date(2026, 9, 6, 7, 5);
    expect(localDay(at)).toBe("2026-10-06");
    expect(localDateTime(at)).toBe("2026-10-06T07:05");
  });
});

describe("the promotion's last day", () => {
  it("sends the picked day as the website does", () => {
    expect(promoEndsOf("2026-10-31")).toBe("2026-10-31T23:59:00Z");
  });

  it("offers today, tomorrow and in 7 days", () => {
    expect(promoQuick("2026-10-28")).toEqual([
      { key: "today", day: "2026-10-28" },
      { key: "tomorrow", day: "2026-10-29" },
      { key: "inWeek", day: "2026-11-04" },
    ]);
  });
});

describe("the scheduled release", () => {
  const now = new Date(2026, 9, 16, 14, 20, 30);

  it("allows from the next minute to the limit ahead", () => {
    const bounds = releaseBounds(now, 365);
    expect(bounds.min).toBe("2026-10-16T14:21");
    // 365 days of the phone's clock (an hour may move with a summer time where the test runs)
    expect(bounds.max).toBe(localDateTime(new Date(now.getTime() + 365 * 86_400_000)));
    expect(bounds.max.slice(0, 10)).toBe("2027-10-16");
    expect(RELEASE_STEP).toBe(15);
  });

  it("writes a picked moment as the typed field does, and sends the same instant", () => {
    expect(releaseTextOf("2026-10-20T14:30")).toBe("2026-10-20 14:30");
    expect(releaseIso(releaseTextOf("2026-10-20T14:30"))).toBe(
      new Date(2026, 9, 20, 14, 30).toISOString(),
    );
    expect(releaseIso("2026-10-20T14:30")).toBe(releaseIso("2026-10-20 14:30"));
  });

  it("says what stops it: nothing picked or past, or typed the wrong way", () => {
    expect(releaseCheck("", now)).toEqual({ at: null, problem: "pick" });
    expect(releaseCheck("2026-10-16 14:00", now)).toEqual({ at: null, problem: "pick" });
    expect(releaseCheck("16/10/2026", now)).toEqual({ at: null, problem: "bad" });
    expect(releaseCheck("2026-10-20 14:30", now)).toEqual({
      at: new Date(2026, 9, 20, 14, 30).toISOString(),
      problem: null,
    });
  });

  it("offers today and tomorrow, then the time", () => {
    expect(releaseQuick("2026-12-31")).toEqual([
      { key: "today", day: "2026-12-31" },
      { key: "tomorrow", day: "2027-01-01" },
    ]);
  });
});

describe("'Partager dans une communauté'", () => {
  it("opens the Communautés tab with the product in the composer", () => {
    expect(shareInCommunityHref("01a11954-ea0a-75d7")).toBe(
      "/communities?share=01a11954-ea0a-75d7",
    );
    expect(shareInCommunityHref("a b")).toBe("/communities?share=a%20b");
  });
});
