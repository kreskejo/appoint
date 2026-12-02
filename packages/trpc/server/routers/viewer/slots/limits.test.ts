import { describe, expect, it } from "vitest";

import { ZIsAvailableInputSchema } from "./isAvailable.schema";
import {
  assertSlotsInputWithinBounds,
  getAllowedDuration,
  MAX_IS_AVAILABLE_SLOTS,
  MAX_SLOTS_RANGE_DAYS,
  MAX_SLOTS_USERNAMES,
} from "./limits";
import { getScheduleSchema } from "./types";

const start = "2026-12-01T00:00:00.000Z";
const plusDays = (days: number) => new Date(new Date(start).getTime() + days * 86400000).toISOString();

describe("slots input bounds (A-2, DOS-01)", () => {
  it("accepts what booking pages ask for", () => {
    expect(() =>
      assertSlotsInputWithinBounds({ startTime: start, endTime: plusDays(62), usernameList: ["a", "b"] })
    ).not.toThrow();
    expect(() =>
      assertSlotsInputWithinBounds({ startTime: start, endTime: plusDays(MAX_SLOTS_RANGE_DAYS) })
    ).not.toThrow();
  });

  it("refuses a range of years in the shared service guard", () => {
    expect(() =>
      assertSlotsInputWithinBounds({ startTime: start, endTime: "2036-12-01T00:00:00.000Z" })
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
    expect(() =>
      assertSlotsInputWithinBounds({ startTime: start, endTime: plusDays(MAX_SLOTS_RANGE_DAYS + 1) })
    ).toThrow();
  });

  it("refuses too many users in the shared service guard", () => {
    const usernameList = Array.from({ length: MAX_SLOTS_USERNAMES + 1 }, (_, i) => `user${i}`);
    expect(() =>
      assertSlotsInputWithinBounds({ startTime: start, endTime: plusDays(1), usernameList })
    ).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });

  it("refuses the same in the tRPC input schema", () => {
    const base = { eventTypeId: 3, startTime: start, timeZone: "Europe/Berlin" };
    expect(getScheduleSchema.safeParse({ ...base, endTime: plusDays(31) }).success).toBe(true);
    expect(getScheduleSchema.safeParse({ ...base, endTime: "2066-12-31T00:00:00.000Z" }).success).toBe(false);
    expect(
      getScheduleSchema.safeParse({
        startTime: start,
        endTime: plusDays(31),
        eventTypeSlug: "dynamic",
        usernameList: Array.from({ length: MAX_SLOTS_USERNAMES + 1 }, (_, i) => `user${i}`),
      }).success
    ).toBe(false);
  });
});

describe("getAllowedDuration (DOS-01 additions)", () => {
  it("keeps lengths the event type offers", () => {
    expect(getAllowedDuration({ requestedDuration: 30, eventLength: 30 })).toBe(30);
    expect(getAllowedDuration({ requestedDuration: "45", eventLength: 30, multipleDuration: [30, 45] })).toBe(
      45
    );
    expect(getAllowedDuration({ requestedDuration: undefined, eventLength: 30 })).toBeUndefined();
  });

  it.each([1, -5, "1", "-5", 0, 7, Number.NaN, "abc"])("ignores the length %s", (requestedDuration) => {
    expect(
      getAllowedDuration({ requestedDuration, eventLength: 30, multipleDuration: [30, 45] })
    ).toBeUndefined();
  });

  it("bounds the length of dynamic group events", () => {
    expect(getAllowedDuration({ requestedDuration: 45, eventLength: 30, isDynamic: true })).toBe(45);
    expect(getAllowedDuration({ requestedDuration: 1, eventLength: 30, isDynamic: true })).toBeUndefined();
  });
});

describe("slots.isAvailable input (R2B area 6a)", () => {
  it("caps the number of slots", () => {
    const slot = { utcStartIso: start, utcEndIso: plusDays(1) };
    const many = (count: number) => ({ eventTypeId: 1, slots: Array.from({ length: count }, () => slot) });
    expect(ZIsAvailableInputSchema.safeParse(many(MAX_IS_AVAILABLE_SLOTS)).success).toBe(true);
    expect(ZIsAvailableInputSchema.safeParse(many(MAX_IS_AVAILABLE_SLOTS + 1)).success).toBe(false);
  });
});
