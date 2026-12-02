import { describe, expect, it, vi } from "vitest";

import {
  assertBookingInputWithinLimits,
  MAX_BOOKING_GUESTS,
  MAX_BOOKING_LOCATION_LENGTH,
  MAX_BOOKING_NAME_LENGTH,
} from "./bookingInputLimits";
import { resolveBookerLocation } from "./resolveBookerLocation";
import { stripInternalBookingFields } from "./stripInternalBookingFields";
import { toPublicBookingResponse } from "./toPublicBookingResponse";
import { assertValidRescheduleTarget, isRescheduleByOriginalParty } from "./validateRescheduleTarget";

const validBody = {
  responses: { name: "Booker", email: "booker@example.com", guests: ["a@example.com"], notes: "hi" },
  metadata: { utm: "x" },
  user: "pro",
};

describe("assertBookingInputWithinLimits (DOS-02, DOS-04, R2B-11, R2B-12)", () => {
  it("accepts an ordinary booking and one at the guest limit", () => {
    expect(() => assertBookingInputWithinLimits(validBody)).not.toThrow();
    const guests = Array.from({ length: MAX_BOOKING_GUESTS }, (_, i) => `g${i}@example.com`);
    expect(() =>
      assertBookingInputWithinLimits({ ...validBody, responses: { ...validBody.responses, guests } })
    ).not.toThrow();
  });

  it("refuses more guests than the limit", () => {
    const guests = Array.from({ length: MAX_BOOKING_GUESTS + 1 }, (_, i) => `g${i}@example.com`);
    expect(() =>
      assertBookingInputWithinLimits({ ...validBody, responses: { ...validBody.responses, guests } })
    ).toThrow(/at most 30 guests/);
  });

  it.each([
    ["name", { name: "a".repeat(MAX_BOOKING_NAME_LENGTH + 1) }],
    ["first name", { name: { firstName: "a".repeat(MAX_BOOKING_NAME_LENGTH + 1), lastName: "b" } }],
    ["location", { location: { value: "a.".repeat(MAX_BOOKING_LOCATION_LENGTH), optionValue: "" } }],
    ["custom answer", { company: "x".repeat(10001) }],
    ["list answer", { tags: Array.from({ length: 101 }, () => "t") }],
  ])("refuses an oversized %s", (_label, override) => {
    expect(() =>
      assertBookingInputWithinLimits({ ...validBody, responses: { ...validBody.responses, ...override } })
    ).toThrow(expect.objectContaining({ statusCode: 400 }));
  });

  it("refuses oversized metadata and too many dynamic users", () => {
    expect(() =>
      assertBookingInputWithinLimits({ ...validBody, metadata: { k: "v".repeat(501) } })
    ).toThrow();
    expect(() =>
      assertBookingInputWithinLimits({ ...validBody, user: Array.from({ length: 31 }, (_, i) => `u${i}`) })
    ).toThrow(/at most 30 users/);
  });
});

describe("resolveBookerLocation (WRB-12, E3)", () => {
  const inPersonOnly = [{ type: "inPerson", address: "London" }];
  const calVideoOnly = [{ type: "integrations:daily" }];

  it("keeps a location type the event type offers and ignores a value sent with an organizer-defined type", () => {
    expect(
      resolveBookerLocation({
        location: { value: "inPerson", optionValue: "" },
        eventLocations: inPersonOnly,
      })
    ).toBe("inPerson");
    expect(
      resolveBookerLocation({
        location: { value: "link", optionValue: "https://evil.example/loc" },
        eventLocations: [{ type: "link", link: "https://meet.example/host" }],
      })
    ).toBe("link");
  });

  it.each([
    [{ value: "https://evil.test/join", optionValue: "" }, inPersonOnly],
    [{ value: "link", optionValue: "https://evil.example/loc" }, calVideoOnly],
    [{ value: "attendeeInPerson", optionValue: "Somewhere" }, calVideoOnly],
    [{ value: "https://evil.test/join", optionValue: "" }, []],
    [{ value: "integrations:nonexistent_video", optionValue: "" }, []],
    [{ value: "javascript:alert(1)", optionValue: "" }, []],
  ])("refuses the booker-chosen location %j", (location, eventLocations) => {
    expect(() => resolveBookerLocation({ location, eventLocations })).toThrow(
      expect.objectContaining({ statusCode: 400 })
    );
  });

  it("takes the attendee's own value only for the types that ask for one", () => {
    expect(
      resolveBookerLocation({
        location: { value: "phone", optionValue: "+4915112345678" },
        eventLocations: [{ type: "phone" }],
      })
    ).toBe("+4915112345678");
    expect(
      resolveBookerLocation({
        location: { value: "attendeeInPerson", optionValue: "My office" },
        eventLocations: [{ type: "attendeeInPerson" }],
      })
    ).toBe("My office");
  });

  it("keeps the organizer default, the default video app and plain text on event types without locations", () => {
    expect(
      resolveBookerLocation({
        location: { value: "conferencing", optionValue: "x" },
        eventLocations: inPersonOnly,
      })
    ).toBe("conferencing");
    expect(
      resolveBookerLocation({
        location: { value: "integrations:daily", optionValue: "" },
        eventLocations: [],
      })
    ).toBe("integrations:daily");
    expect(
      resolveBookerLocation({ location: { value: "New York", optionValue: "" }, eventLocations: [] })
    ).toBe("New York");
  });

  it("refuses an oversized location before any pattern is run on it", () => {
    expect(() =>
      resolveBookerLocation({ location: { value: "a.".repeat(5000), optionValue: "" }, eventLocations: [] })
    ).toThrow(/longer than/);
  });
});

describe("stripInternalBookingFields (WRB-07)", () => {
  it("removes the server-only switches and keeps the booking", () => {
    const stripped = stripInternalBookingFields({
      eventTypeId: 1,
      start: "2026-12-01T10:00:00Z",
      noEmail: true,
      luckyUsers: [5],
      appsStatus: [],
      allRecurringDates: [{ start: "x" }],
      isFirstRecurringSlot: false,
      numSlotsToCheckForAvailability: 0,
      _isDryRun: false,
    });
    expect(stripped).toEqual({ eventTypeId: 1, start: "2026-12-01T10:00:00Z", _isDryRun: false });
  });
});

describe("toPublicBookingResponse (WRB-02, WRB-03, CRY-02)", () => {
  const row = {
    uid: "abc",
    oneTimePassword: "92957228-3952-4c95-9361-1f3df4f95ad0",
    userPrimaryEmail: "host@example.com",
    responses: { email: "first@example.com" },
    user: {
      id: 9,
      name: "Host",
      username: "host",
      timeZone: "UTC",
      email: "host@example.com",
      twoFactorSecret: "secret",
      backupCodes: "codes",
      role: "ADMIN",
    },
    attendees: [
      { email: "Me@example.com", name: "Me" },
      { email: "other@example.com", name: "Other" },
    ],
    references: [
      {
        type: "zoom_video",
        uid: "1",
        meetingUrl: "https://zoom.example/j/1",
        meetingPassword: "host-secret",
        credentialId: 451,
        externalCalendarId: "host@example.com",
        thirdPartyRecurringEventId: "rec",
      },
    ],
    payment: [{ id: 1, data: { clientSecret: "x" } }],
  };

  it("removes the confirmation token, user secrets, credential ids and payment rows", () => {
    const result = toPublicBookingResponse(row, { bookerEmail: "me@example.com" });
    expect(result.oneTimePassword).toBeNull();
    expect(result.user).toEqual({ email: null, name: "Host", username: "host", timeZone: "UTC" });
    expect(result.references[0]).toMatchObject({
      meetingUrl: "https://zoom.example/j/1",
      meetingPassword: null,
      credentialId: null,
      externalCalendarId: null,
      thirdPartyRecurringEventId: "rec",
    });
    expect(result.payment).toEqual([]);
    expect(result.attendees).toHaveLength(2);
    expect(JSON.stringify(result)).not.toMatch(/twoFactorSecret|backupCodes|host-secret|92957228/);
  });

  it("returns only the caller's attendee and no shared answers on a seated event that hides attendees", () => {
    const result = toPublicBookingResponse(row, {
      bookerEmail: "me@example.com",
      seatsPerTimeSlot: 3,
      seatsShowAttendees: false,
      hideOrganizerEmail: true,
    });
    expect(result.attendees).toEqual([{ email: "Me@example.com", name: "Me" }]);
    expect(result.responses).toBeNull();
    expect(result.userPrimaryEmail).toBeNull();
  });
});

describe("assertValidRescheduleTarget (WRB-04, WRB-06, AS-01, R2A-02, R2A-03)", () => {
  const original = {
    uid: "orig",
    userId: 9,
    eventTypeId: 7,
    dynamicEventSlugRef: null,
    dynamicGroupSlugRef: null,
    attendees: [{ email: "booker@example.com" }],
    eventType: { disableRescheduling: false },
  };
  const prismaWith = (successor: unknown) =>
    ({ booking: { findFirst: vi.fn().mockResolvedValue(successor) } }) as never;
  const args = {
    eventType: { id: 7, seatsPerTimeSlot: null },
    eventTypeSlug: "open",
    dynamicUserList: ["host"],
  };

  it("accepts a reschedule within the same event type", async () => {
    await expect(
      assertValidRescheduleTarget({ ...args, originalBooking: original, prismaClient: prismaWith(null) })
    ).resolves.toBeUndefined();
  });

  it("refuses a booking of another event type", async () => {
    await expect(
      assertValidRescheduleTarget({
        ...args,
        eventType: { id: 8, seatsPerTimeSlot: null },
        originalBooking: original,
        prismaClient: prismaWith(null),
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("refuses when the event type disables rescheduling", async () => {
    await expect(
      assertValidRescheduleTarget({
        ...args,
        originalBooking: { ...original, eventType: { disableRescheduling: true } },
        prismaClient: prismaWith(null),
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("refuses a booking that was already rescheduled (no replay of a paid booking)", async () => {
    await expect(
      assertValidRescheduleTarget({ ...args, originalBooking: original, prismaClient: prismaWith({ id: 2 }) })
    ).rejects.toMatchObject({ statusCode: 400, message: "This booking has already been rescheduled" });
  });

  it("binds dynamic group bookings to slug and group", async () => {
    const dynamicOriginal = {
      ...original,
      eventTypeId: null,
      dynamicEventSlugRef: "dynamic",
      dynamicGroupSlugRef: "a+b",
    };
    const dynamicArgs = { eventType: { id: 0, seatsPerTimeSlot: null }, eventTypeSlug: "dynamic" };
    await expect(
      assertValidRescheduleTarget({
        ...dynamicArgs,
        dynamicUserList: ["B", "a"],
        originalBooking: dynamicOriginal,
        prismaClient: prismaWith(null),
      })
    ).resolves.toBeUndefined();
    await expect(
      assertValidRescheduleTarget({
        ...dynamicArgs,
        dynamicUserList: ["a", "mallory"],
        originalBooking: dynamicOriginal,
        prismaClient: prismaWith(null),
      })
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("isRescheduleByOriginalParty (WRB-04: verification and limits are not skipped for a new booker)", () => {
  const originalBooking = { userId: 9, attendees: [{ email: "Booker@example.com" }] };

  it("is true for the original booker and for the organizer", () => {
    expect(
      isRescheduleByOriginalParty({ originalBooking, bookerEmail: "booker@EXAMPLE.com", userId: -1 })
    ).toBe(true);
    expect(isRescheduleByOriginalParty({ originalBooking, bookerEmail: "x@example.com", userId: 9 })).toBe(
      true
    );
  });

  it("is false for another address, for another seat and without an original booking", () => {
    expect(
      isRescheduleByOriginalParty({ originalBooking, bookerEmail: "ceo@bigcorp.example", userId: -1 })
    ).toBe(false);
    expect(
      isRescheduleByOriginalParty({
        originalBooking,
        bookerEmail: "booker@example.com",
        seatAttendeeEmail: "seat@example.com",
        userId: -1,
      })
    ).toBe(false);
    expect(
      isRescheduleByOriginalParty({ originalBooking: null, bookerEmail: "booker@example.com", userId: 9 })
    ).toBe(false);
  });
});
