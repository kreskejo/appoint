import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/prisma", () => ({ default: {}, prisma: {} }));
vi.mock("@calcom/features/auth/lib/getServerSession", () => ({ getServerSession: vi.fn() }));

import { buildVideoPageBooking } from "./[uid]/getServerSideProps";

const booking = {
  uid: "uid-1",
  title: "Class",
  description: null,
  startTime: "2026-12-01T10:00:00.000Z",
  endTime: "2026-12-01T11:00:00.000Z",
  user: { id: 4, name: "Host", email: "host@example.com", timeZone: "UTC", twoFactorSecret: "x" },
  attendees: [
    { id: 1, name: "Alice", email: "alice@example.org", phoneNumber: "+491", bookingId: 9 },
    { id: 2, name: "Bob", email: "bob@example.org", phoneNumber: null, bookingId: 9 },
  ],
  references: [{ credentialId: 451, meetingPassword: "host-token" }],
  userPrimaryEmail: "host@example.com",
  eventType: { users: [{ email: "other-host@example.com" }] },
};

describe("buildVideoPageBooking (WRB-09)", () => {
  it("hides the other seat holders and the organizer address from a visitor", () => {
    const result = buildVideoPageBooking({
      booking,
      organization: null,
      eventTypePrivacy: { seatsPerTimeSlot: 5, seatsShowAttendees: false, hideOrganizerEmail: true },
      isOrganizer: false,
      sessionUserEmail: "BOB@example.org",
    });
    expect(result.attendees).toEqual([{ id: 2, name: "Bob", email: "bob@example.org" }]);
    expect(result.user?.email).toBe("");
    const serialized = JSON.stringify(result);
    expect(serialized).not.toMatch(/alice|host@example|other-host|host-token|451|twoFactorSecret/);
  });

  it("gives an anonymous visitor of such an event no attendee at all", () => {
    const result = buildVideoPageBooking({
      booking,
      organization: null,
      eventTypePrivacy: { seatsPerTimeSlot: 5, seatsShowAttendees: false, hideOrganizerEmail: false },
      isOrganizer: false,
      sessionUserEmail: null,
    });
    expect(result.attendees).toEqual([]);
    expect(result.user?.email).toBe("host@example.com");
  });

  it("shows everything the page renders to the organizer and on ordinary events", () => {
    const forHost = buildVideoPageBooking({
      booking,
      organization: null,
      eventTypePrivacy: { seatsPerTimeSlot: 5, seatsShowAttendees: false, hideOrganizerEmail: true },
      isOrganizer: true,
      sessionUserEmail: "host@example.com",
    });
    expect(forHost.attendees).toHaveLength(2);
    expect(forHost.user?.email).toBe("host@example.com");

    const ordinary = buildVideoPageBooking({
      booking,
      organization: null,
      eventTypePrivacy: { seatsPerTimeSlot: null, seatsShowAttendees: null, hideOrganizerEmail: false },
      isOrganizer: false,
      sessionUserEmail: null,
    });
    expect(ordinary.attendees).toHaveLength(2);
    expect(JSON.stringify(ordinary)).not.toMatch(/host-token|451|other-host/);
  });
});
