import { describe, expect, it } from "vitest";

import { isDayBeyondRollingWindow } from "./validateBookingTimeIsWithinRollingWindow";

// 2026-06-01 is a Monday.
const today = "2026-06-01";

describe("isDayBeyondRollingWindow", () => {
  it("accepts the day that is the last bookable day of the window", () => {
    expect(
      isDayBeyondRollingWindow({
        bookableDates: ["2026-06-01", "2026-06-03"],
        requestedDate: "2026-06-05",
        today,
        periodDays: 3,
        periodCountCalendarDays: true,
      })
    ).toBe(false);
  });

  it("refuses a day after as many bookable days as the window has", () => {
    expect(
      isDayBeyondRollingWindow({
        bookableDates: ["2026-06-01", "2026-06-03", "2026-06-05"],
        requestedDate: "2026-06-08",
        today,
        periodDays: 3,
        periodCountCalendarDays: true,
      })
    ).toBe(true);
  });

  it("does not count days that are not bookable, so the window reaches further", () => {
    expect(
      isDayBeyondRollingWindow({
        bookableDates: ["2026-06-10", "2026-06-20"],
        requestedDate: "2026-06-30",
        today,
        periodDays: 3,
        periodCountCalendarDays: true,
      })
    ).toBe(false);
  });

  it("counts only weekdays when calendar days are not counted", () => {
    const weekend = ["2026-06-06", "2026-06-07"];
    expect(
      isDayBeyondRollingWindow({
        bookableDates: ["2026-06-05", ...weekend],
        requestedDate: "2026-06-08",
        today,
        periodDays: 2,
        periodCountCalendarDays: false,
      })
    ).toBe(false);
    expect(
      isDayBeyondRollingWindow({
        bookableDates: ["2026-06-05", ...weekend],
        requestedDate: "2026-06-08",
        today,
        periodDays: 2,
        periodCountCalendarDays: true,
      })
    ).toBe(true);
  });

  it("counts today even on a weekend, as the slot service does", () => {
    expect(
      isDayBeyondRollingWindow({
        bookableDates: ["2026-06-06"],
        requestedDate: "2026-06-08",
        today: "2026-06-06",
        periodDays: 1,
        periodCountCalendarDays: false,
      })
    ).toBe(true);
  });

  it("always accepts today and ignores days before it", () => {
    expect(
      isDayBeyondRollingWindow({
        bookableDates: ["2026-05-28", "2026-05-29"],
        requestedDate: today,
        today,
        periodDays: 1,
        periodCountCalendarDays: true,
      })
    ).toBe(false);
    expect(
      isDayBeyondRollingWindow({
        bookableDates: ["2026-05-28", "2026-05-29"],
        requestedDate: "2026-06-02",
        today,
        periodDays: 2,
        periodCountCalendarDays: true,
      })
    ).toBe(false);
  });

  it("leaves only today bookable when the window has no days", () => {
    expect(
      isDayBeyondRollingWindow({
        bookableDates: [],
        requestedDate: "2026-06-02",
        today,
        periodDays: 0,
        periodCountCalendarDays: true,
      })
    ).toBe(true);
  });
});
