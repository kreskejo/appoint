import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@calcom/prisma", () => ({ default: { bookingSeat: { findUnique } } }));
vi.mock("@calcom/features/bookings/lib/getBookingFields", () => ({
  getBookingFieldsWithSystemFields: vi.fn(),
}));

import { handleSeatsEventTypeOnBooking } from "./booking";

const eventType = { seatsPerTimeSlot: 2, seatsShowAttendees: false, seatsShowAvailabilityCount: false };
const bookingInfo = () => ({
  id: 6666,
  responses: {},
  attendees: [
    { name: "A", email: "seatA@example.org", phoneNumber: null },
    { name: "B", email: "seatB@example.org", phoneNumber: null },
  ],
  seatsReferences: [{ referenceUid: "ref-A" }, { referenceUid: "ref-B" }],
});
const seatRow = (referenceUid: string, email: string, bookingId = 6666) => ({
  id: 1,
  referenceUid,
  bookingId,
  attendeeId: 1,
  data: { description: "note", responses: { email } },
  attendee: { name: "x", email, phoneNumber: null },
});

describe("handleSeatsEventTypeOnBooking (WRB-05)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sends a visitor without a seat reference no seat references at all", async () => {
    const info = bookingInfo();
    await handleSeatsEventTypeOnBooking(eventType, info as never, undefined, false);
    expect(info.seatsReferences).toEqual([]);
    expect(info.attendees).toEqual([]);
  });

  it("sends a seat holder only the own reference and the own attendee", async () => {
    findUnique.mockResolvedValue(seatRow("ref-B", "seatB@example.org"));
    const info = bookingInfo();
    await handleSeatsEventTypeOnBooking(eventType, info as never, "ref-B", false);
    expect(info.seatsReferences).toEqual([{ referenceUid: "ref-B" }]);
    expect(info.attendees).toEqual([{ name: "B", email: "seatB@example.org", phoneNumber: null }]);
  });

  it("ignores a seat reference that belongs to another booking", async () => {
    findUnique.mockResolvedValue(seatRow("ref-X", "other@example.org", 1));
    const info = bookingInfo();
    await handleSeatsEventTypeOnBooking(eventType, info as never, "ref-X", false);
    expect(info.seatsReferences).toEqual([]);
    expect(info.responses).toEqual({});
  });
});
