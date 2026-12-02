import { assertIsSingleSlotOfEventType } from "@/modules/slots/lib/reservation-bounds";
import { BadRequestException } from "@nestjs/common";

describe("assertIsSingleSlotOfEventType", () => {
  const now = new Date("2026-11-27T12:00:00Z").getTime();
  const check = (start: string, end: string, multipleDuration?: number[]) => () =>
    assertIsSingleSlotOfEventType({
      slotUtcStartDate: start,
      slotUtcEndDate: end,
      eventLength: 30,
      multipleDuration,
      now,
    });

  it("accepts a slot of the event type's length", () => {
    expect(check("2026-12-16T09:00:00Z", "2026-12-16T09:30:00Z")).not.toThrow();
    expect(check("2026-12-16T09:00:00Z", "2026-12-16T10:00:00Z", [30, 60])).not.toThrow();
  });

  it("accepts the far-future dates API clients test with", () => {
    expect(check("2050-09-05T10:00:00Z", "2050-09-05T10:30:00Z")).not.toThrow();
  });

  it("refuses a range that is not a slot of the event type", () => {
    // one request used to hide a whole year of a host's calendar
    expect(check("2026-12-01T00:00:00Z", "2027-12-01T00:00:00Z")).toThrow(BadRequestException);
    expect(check("2026-12-16T09:00:00Z", "2026-12-16T10:00:00Z")).toThrow(BadRequestException);
    expect(check("2026-12-16T09:30:00Z", "2026-12-16T09:00:00Z")).toThrow(BadRequestException);
    expect(check("nonsense", "2026-12-16T09:00:00Z")).toThrow(BadRequestException);
  });

  it("refuses a slot that is over or decades away", () => {
    expect(check("2026-11-26T09:00:00Z", "2026-11-26T09:30:00Z")).toThrow(BadRequestException);
    expect(check("2060-01-01T09:00:00Z", "2060-01-01T09:30:00Z")).toThrow(BadRequestException);
  });
});
