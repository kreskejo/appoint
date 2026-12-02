// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

const notes = '<img src=x onerror=alert(1)><a href="https://evil.example">Reset your password</a>';

const prismaMock = vi.hoisted(() => ({
  booking: { findUnique: vi.fn() },
  eventType: { findUnique: vi.fn() },
  profile: { findFirst: vi.fn() },
}));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock, bookingMinimalSelect: {} }));
vi.mock("@calcom/i18n/server", () => ({ getTranslation: async () => (key: string) => key }));
vi.mock("@calcom/app-store/delegationCredential", () => ({
  enrichUserWithDelegationCredentials: async ({ user }: { user: unknown }) => user,
}));
vi.mock("@calcom/features/eventtypes/di/EventTypeService.container", () => ({
  getEventTypeService: () => ({ shouldHideBrandingForEventType: async () => false }),
}));

import { getBooking } from "./getBooking";

describe("payment getBooking (mails after a successful payment, E2)", () => {
  it("passes the booker's notes as text and the host's event description as description", async () => {
    prismaMock.booking.findUnique.mockResolvedValue({
      id: 1,
      uid: "uid",
      title: "30min",
      description: notes,
      startTime: new Date("2026-12-01T10:00:00Z"),
      endTime: new Date("2026-12-01T10:30:00Z"),
      customInputs: {},
      responses: { name: "Booker", email: "b@example.com" },
      attendees: [{ name: "Booker", email: "b@example.com", timeZone: "UTC", locale: "en" }],
      eventTypeId: 5,
      userId: 4,
      metadata: {},
      location: null,
      destinationCalendar: null,
      eventType: {
        slug: "30min",
        description: "Host description",
        bookingFields: null,
        hosts: [],
        owner: null,
      },
      user: {
        id: 4,
        email: "host@example.com",
        name: "Host",
        username: "host",
        timeZone: "UTC",
        locale: "en",
        timeFormat: 12,
        credentials: [],
        destinationCalendar: null,
        profiles: [],
      },
    });
    prismaMock.eventType.findUnique.mockResolvedValue({ id: 5, metadata: null });
    prismaMock.profile.findFirst.mockResolvedValue(null);

    const { evt } = await getBooking(1);

    expect(evt.description).toBe("Host description");
    expect(evt.additionalNotes).toBe(notes);
  });
});
