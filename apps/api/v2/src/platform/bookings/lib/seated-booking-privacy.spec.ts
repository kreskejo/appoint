import { hideSeatedBookingDetails } from "@/platform/bookings/lib/seated-booking-privacy";

describe("hideSeatedBookingDetails", () => {
  const booking = {
    uid: "abc",
    attendees: [{ email: "a@example.net" }, { email: "b@example.net" }],
    seatsReferences: [{ referenceUid: "seat-a" }, { referenceUid: "seat-b" }],
    responses: { name: "A", email: "a@example.net" },
  };

  it("returns an ordinary booking unchanged", () => {
    const ordinary = { ...booking, seatsReferences: [] };
    expect(hideSeatedBookingDetails(ordinary, { seatsPerTimeSlot: null, seatsShowAttendees: false })).toBe(
      ordinary
    );
    expect(hideSeatedBookingDetails(ordinary, null)).toBe(ordinary);
  });

  it("hides the participants and every seat uid when the organizer hides attendees", () => {
    const result = hideSeatedBookingDetails(booking, { seatsPerTimeSlot: 5, seatsShowAttendees: false });
    expect(result).toEqual({ uid: "abc", attendees: [], seatsReferences: [], responses: {} });
  });

  it("never returns seat uids, also when attendees are shown", () => {
    const result = hideSeatedBookingDetails(booking, { seatsPerTimeSlot: 5, seatsShowAttendees: true });
    expect(result.seatsReferences).toEqual([]);
    expect(result.attendees).toHaveLength(2);
  });

  it("treats a booking with seat references as seated when the event type is gone", () => {
    expect(hideSeatedBookingDetails(booking, null)).toEqual({
      uid: "abc",
      attendees: [],
      seatsReferences: [],
      responses: {},
    });
  });
});
