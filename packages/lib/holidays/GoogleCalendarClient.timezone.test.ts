import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { GoogleCalendarClient } from "./GoogleCalendarClient";

// Google returns public-holiday events as all-day events, so `start.date` is a
// bare calendar date ("2026-01-01") with no time or offset. The rest of the
// holiday code reads stored dates back with `.utc()`, assuming UTC midnight.
// Parsing the bare date in server-local time shifts it to the previous UTC day
// on a positive-offset server, so the holiday lands on the wrong calendar day.
// These tests run under Asia/Tokyo (+09:00) to expose that.
const originalTZ = process.env.TZ;

describe("GoogleCalendarClient.fetchHolidays all-day date parsing", () => {
  beforeAll(() => {
    process.env.TZ = "Asia/Tokyo";
  });
  afterAll(() => {
    process.env.TZ = originalTZ;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses an all-day holiday date as UTC midnight regardless of server timezone", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          ({
            json: async () => ({
              items: [{ id: "newyear", summary: "New Year's Day", start: { date: "2026-01-01" } }],
            }),
          }) as unknown as Response
      )
    );

    const client = new GoogleCalendarClient("test-key");
    const holidays = await client.fetchHolidays("US", 2026);

    expect(holidays).toHaveLength(1);
    expect(holidays[0].date.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});
