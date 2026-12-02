import { afterEach, describe, expect, it } from "vitest";

import {
  getTargetOriginForParent,
  isMessageFromEmbedder,
  resetEmbedderOriginForTests,
  sanitizeEventDetailForParent,
} from "../lib/parentMessaging";

function fakeWindow({ ancestorOrigins }: { ancestorOrigins?: string[] } = {}) {
  const parent = {} as Window;
  const win = {
    parent,
    location: { ancestorOrigins: ancestorOrigins as unknown as DOMStringList },
  } as unknown as Window;
  return { win, parent };
}

describe("isMessageFromEmbedder", () => {
  afterEach(() => {
    resetEmbedderOriginForTests();
  });

  it("refuses a message from a window that is not the parent (M3)", () => {
    const { win } = fakeWindow();
    const otherWindow = {} as Window;
    expect(isMessageFromEmbedder({ source: otherWindow, origin: "https://evil.example" }, win)).toBe(false);
    expect(isMessageFromEmbedder({ source: null, origin: "https://evil.example" }, win)).toBe(false);
    // A refused message must not pin the origin
    expect(getTargetOriginForParent(win)).toBe("*");
  });

  it("accepts the parent and pins its origin with the first message", () => {
    const { win, parent } = fakeWindow();
    expect(isMessageFromEmbedder({ source: parent, origin: "https://customer.example" }, win)).toBe(true);
    expect(isMessageFromEmbedder({ source: parent, origin: "https://customer.example" }, win)).toBe(true);
    expect(isMessageFromEmbedder({ source: parent, origin: "https://evil.example" }, win)).toBe(false);
    expect(getTargetOriginForParent(win)).toBe("https://customer.example");
  });

  it("uses the parent origin reported by the browser before any message arrived", () => {
    const { win, parent } = fakeWindow({
      ancestorOrigins: ["https://customer.example", "https://top.example"],
    });
    expect(getTargetOriginForParent(win)).toBe("https://customer.example");
    expect(isMessageFromEmbedder({ source: parent, origin: "https://evil.example" }, win)).toBe(false);
    expect(isMessageFromEmbedder({ source: parent, origin: "https://customer.example" }, win)).toBe(true);
  });

  it("treats a hidden parent origin as unknown and can't address an opaque one", () => {
    const { win, parent } = fakeWindow({ ancestorOrigins: ["null"] });
    expect(getTargetOriginForParent(win)).toBe("*");
    expect(isMessageFromEmbedder({ source: parent, origin: "https://customer.example" }, win)).toBe(true);
    expect(getTargetOriginForParent(win)).toBe("https://customer.example");

    resetEmbedderOriginForTests();
    const sandboxed = fakeWindow();
    expect(isMessageFromEmbedder({ source: sandboxed.parent, origin: "null" }, sandboxed.win)).toBe(true);
    expect(getTargetOriginForParent(sandboxed.win)).toBe("*");
  });
});

describe("sanitizeEventDetailForParent", () => {
  // Shape of the object the booking page used to hand to the embedding page (audit finding M6)
  const fullBooking = {
    id: 7,
    uid: "auHT2ChUpw8VJ1a6tZKU2C",
    title: "30min between Pro and Victim",
    startTime: "2026-11-27T10:00:00.000Z",
    endTime: "2026-11-27T10:30:00.000Z",
    eventTypeId: 3,
    status: "ACCEPTED",
    paid: false,
    idempotencyKey: "k",
    oneTimePassword: "otp",
    userPrimaryEmail: "pro@example.com",
    description: "confidential: discuss acquisition",
    location: "+49 170 0000000",
    cancellationReason: "private reason",
    responses: {
      name: "Victim Attendee",
      email: "victim.attendee@corp.example",
      notes: "confidential: discuss acquisition",
      guests: ["guest@corp.example"],
    },
    attendees: [{ id: 7841, email: "victim.attendee@corp.example", name: "Victim Attendee" }],
    user: { email: "pro@example.com", name: "Pro", timeZone: "Europe/Berlin" },
    references: [{ type: "google_calendar", uid: "", credentialId: 440 }],
    payment: [],
    metadata: { videoCallUrl: "https://example.org/v" },
  };
  const fullEventType = {
    id: 3,
    slug: "30min",
    title: "30 min",
    length: 30,
    price: 0,
    currency: "usd",
    requiresConfirmation: false,
    users: [{ name: "Pro", email: "pro@example.com" }],
    bookingFields: [{ name: "notes" }],
    metadata: { apps: { stripe: { enabled: true } } },
    successRedirectUrl: "https://example.org/thanks",
  };
  const organizer = { name: "Pro", email: "pro@example.com", timeZone: "Europe/Berlin" };

  it.each(["bookingSuccessful", "rescheduleBookingSuccessful", "bookingCancelled"])(
    "keeps the event and its documented fields but removes attendee data from %s",
    (type) => {
      const detail = {
        type,
        namespace: "",
        fullType: `CAL::${type}`,
        data: {
          booking: fullBooking,
          eventType: fullEventType,
          date: "2026-11-27T10:00:00.000Z",
          duration: 30,
          organizer,
          confirmed: true,
        },
      };
      const sanitized = sanitizeEventDetailForParent(detail);

      expect(sanitized.type).toBe(type);
      expect(sanitized.fullType).toBe(`CAL::${type}`);
      expect(sanitized.data).toEqual({
        booking: {
          id: 7,
          uid: "auHT2ChUpw8VJ1a6tZKU2C",
          title: "30min between Pro and Victim",
          startTime: "2026-11-27T10:00:00.000Z",
          endTime: "2026-11-27T10:30:00.000Z",
          eventTypeId: 3,
          status: "ACCEPTED",
          paid: false,
        },
        eventType: {
          id: 3,
          slug: "30min",
          title: "30 min",
          length: 30,
          price: 0,
          currency: "usd",
          requiresConfirmation: false,
        },
        date: "2026-11-27T10:00:00.000Z",
        duration: 30,
        organizer,
        confirmed: true,
      });

      const serialized = JSON.stringify(sanitized);
      for (const secret of [
        "victim.attendee@corp.example",
        "Victim Attendee",
        "confidential",
        "guest@corp.example",
        "otp",
        "credentialId",
        "private reason",
        "+49 170",
      ]) {
        expect(serialized).not.toContain(secret);
      }
      // The page's own listeners still get the original object
      expect(detail.data.booking).toBe(fullBooking);
    }
  );

  it("passes the documented events through untouched", () => {
    const v2 = {
      type: "bookingSuccessfulV2",
      namespace: "",
      fullType: "CAL::bookingSuccessfulV2",
      data: {
        uid: "auHT2ChUpw8VJ1a6tZKU2C",
        title: "t",
        startTime: "s",
        endTime: "e",
        eventTypeId: 3,
        status: "ACCEPTED",
        paymentRequired: false,
        isRecurring: false,
        videoCallUrl: "https://example.org/v",
      },
    };
    expect(sanitizeEventDetailForParent(v2)).toBe(v2);

    for (const detail of [
      { type: "__dimensionChanged", data: { iframeHeight: 10, iframeWidth: 20, isFirstTime: true } },
      { type: "__iframeReady", data: { isPrerendering: false } },
      { type: "linkReady", data: {} },
      { type: "routed", data: { actionType: "customPageMessage", actionValue: "hi" } },
      { type: "linkFailed", data: { code: "404", msg: "Problem loading the link", data: { url: "u" } } },
      { type: "eventTypeSelected", data: { eventType: { id: 1, slug: "a" } } },
    ]) {
      expect(sanitizeEventDetailForParent(detail)).toBe(detail);
    }
  });

  it("copes with a missing booking or event type", () => {
    expect(
      sanitizeEventDetailForParent({
        type: "bookingCancelled",
        data: { booking: null, eventType: undefined },
      }).data
    ).toEqual({ booking: null, eventType: undefined });
  });
});
