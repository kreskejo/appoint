import { describe, expect, it, vi } from "vitest";

vi.mock("@calcom/prisma", () => ({ default: {}, prisma: {} }));
vi.mock("@calcom/features/CalendarEventBuilder", () => ({ CalendarEventBuilder: {} }));
vi.mock("@calcom/emails/email-manager", () => ({ sendRescheduledSeatEmailAndSMS: vi.fn() }));
vi.mock("@calcom/i18n/server", () => ({ getTranslation: vi.fn() }));
vi.mock("../../lib/lastAttendeeDeleteBooking", () => ({ default: vi.fn() }));
vi.mock("../../../handleNewBooking/findBookingQuery", () => ({ findBookingQuery: vi.fn() }));

import { moveSeatToBooking } from "./attendeeRescheduleSeatedBooking";

function fakePrisma(seatsInTarget: number) {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    booking: {
      findUnique: vi.fn().mockResolvedValue({
        status: "ACCEPTED",
        attendees: Array.from({ length: seatsInTarget }, (_, i) => ({ id: 100 + i, bookingSeat: { id: i } })),
      }),
    },
    attendee: { update: vi.fn() },
    bookingSeat: { update: vi.fn() },
  };
  return { tx, client: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as never };
}

describe("moveSeatToBooking (R2A-06)", () => {
  const input = {
    attendeeId: 7,
    bookingSeatId: 9,
    sourceBookingId: 4,
    targetBookingId: 55,
    seatsPerTimeSlot: 2,
  };

  it("moves the seat while the target slot has room, under a row lock", async () => {
    const { tx, client } = fakePrisma(1);
    await moveSeatToBooking(input, client);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.attendee.update).toHaveBeenCalledWith({
      where: { id: 7, bookingId: 4 },
      data: { bookingId: 55 },
    });
    expect(tx.bookingSeat.update).toHaveBeenCalledWith({
      where: { id: 9, bookingId: 4, attendeeId: 7 },
      data: { bookingId: 55 },
    });
  });

  it("refuses to move a seat into a slot that is already full", async () => {
    const { tx, client } = fakePrisma(2);
    await expect(moveSeatToBooking(input, client)).rejects.toMatchObject({
      statusCode: 409,
      message: "booking_seats_full_error",
    });
    expect(tx.attendee.update).not.toHaveBeenCalled();
    expect(tx.bookingSeat.update).not.toHaveBeenCalled();
  });
});
