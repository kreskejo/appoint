import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());
vi.mock("@calcom/prisma", () => {
  const prisma = { user: { findUnique } };
  return { default: prisma, prisma };
});

import type { Booking, TUser } from "./addGuests.handler";
import { buildCalendarEvent, validateUserPermissions } from "./addGuests.handler";

vi.mock("@calcom/i18n/server", () => ({ getTranslation: async () => (key: string) => key }));

const booking = { userId: 1, attendees: [{ email: "victim@corp.test" }] } as unknown as Booking;
const squatter = { id: 9157, email: "victim@corp.test" } as unknown as TUser;

describe("validateUserPermissions (add or remove guests)", () => {
  beforeEach(() => {
    findUnique.mockReset();
  });

  it("does not treat an account that only claims the attendee's address as the attendee", async () => {
    findUnique.mockResolvedValue({ emailVerified: null, isPlatformManaged: false });

    await expect(validateUserPermissions(booking, squatter)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("accepts the attendee whose address is verified", async () => {
    findUnique.mockResolvedValue({ emailVerified: new Date(), isPlatformManaged: false });

    await expect(validateUserPermissions(booking, squatter)).resolves.toBeUndefined();
  });

  it("accepts the organizer without looking at the address", async () => {
    await expect(
      validateUserPermissions(booking, { id: 1, email: "host@example.com" } as unknown as TUser)
    ).resolves.toBeUndefined();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("refuses everybody else", async () => {
    findUnique.mockResolvedValue({ emailVerified: new Date(), isPlatformManaged: false });

    await expect(
      validateUserPermissions(booking, { id: 2, email: "other@example.com" } as unknown as TUser)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("buildCalendarEvent (add guests mail, E2)", () => {
  it("passes the booker's notes as text and the host's event description as description", async () => {
    const notes = '<img src=x onerror=alert(1)><a href="https://evil.example">Reset your password</a>';
    const evt = await buildCalendarEvent(
      {
        title: "30min",
        description: notes,
        startTime: new Date("2026-12-01T10:00:00Z"),
        endTime: new Date("2026-12-01T10:30:00Z"),
        references: [],
        attendees: [],
        uid: "uid",
        eventType: { title: "30min", description: "Host description" },
      } as unknown as Booking,
      { email: "host@example.com", name: "Host", timeZone: "UTC", locale: "en" } as never,
      []
    );

    expect(evt.description).toBe("Host description");
    expect(evt.additionalNotes).toBe(notes);
  });
});
