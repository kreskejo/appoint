import { describe, expect, it } from "vitest";

import { TimeFormat } from "@calcom/lib/timeFormat";

import { parseDateTimeWithTimeZone, parseRecurringDates } from "./parse-dates";

describe("parseDateTimeWithTimeZone", () => {
  // 2024-01-15T13:00:00Z -> 13:00 UTC, which is 1pm / 13:00 depending on format.
  const date = new Date("2024-01-15T13:00:00Z");

  it("formats in 12h by default", () => {
    const out = parseDateTimeWithTimeZone(date, "en-US", "UTC");
    expect(out.startsWith("1:00pm")).toBe(true);
  });

  it("formats in 24h when selectedTimeFormat is TWENTY_FOUR_HOUR", () => {
    const out = parseDateTimeWithTimeZone(date, "en-US", "UTC", {
      selectedTimeFormat: TimeFormat.TWENTY_FOUR_HOUR,
    });
    expect(out.startsWith("13:00")).toBe(true);
  });

  it("does not leak the 24h format into a later default call", () => {
    // Prime the shared state with a 24h call...
    parseDateTimeWithTimeZone(date, "en-US", "UTC", {
      selectedTimeFormat: TimeFormat.TWENTY_FOUR_HOUR,
    });
    // ...the next default call must still be 12h.
    const out = parseDateTimeWithTimeZone(date, "en-US", "UTC");
    expect(out.startsWith("1:00pm")).toBe(true);
  });

  it("does not leak the timezone from a previous call", () => {
    // Tokyo is UTC+9, so 13:00Z -> 22:00 / 10:00pm.
    parseDateTimeWithTimeZone(date, "en-US", "Asia/Tokyo");
    // A following UTC call must render 13:00Z as 1pm, not Tokyo's 10pm.
    const out = parseDateTimeWithTimeZone(date, "en-US", "UTC");
    expect(out.startsWith("1:00pm")).toBe(true);
  });
});

describe("recurring wall-clock times", () => {
  it("uses the local month for a series that starts on a different UTC date", () => {
    const [, dates] = parseRecurringDates(
      {
        startDate: "2027-01-31T10:15:00Z",
        timeZone: "Pacific/Kiritimati",
        recurringEvent: { freq: 1, interval: 1, count: 2 },
        recurringCount: 2,
      },
      "en"
    );
    expect(dates[1].toISOString()).toBe("2027-02-28T10:15:00.000Z");
  });

  it.each([
    ["2027-03-24T08:00:00Z", "2027-03-31T07:00:00.000Z"],
    ["2027-10-27T07:00:00Z", "2027-11-03T08:00:00.000Z"],
  ])("keeps 09:00 Europe/Berlin across the clock change after %s", (startDate, expected) => {
    const [, dates] = parseRecurringDates(
      {
        startDate,
        timeZone: "Europe/Berlin",
        recurringEvent: { freq: 2, interval: 1, count: 2 },
        recurringCount: 2,
      },
      "de"
    );
    expect(dates.map((d) => d.toISOString())).toEqual([new Date(startDate).toISOString(), expected]);
  });
});
