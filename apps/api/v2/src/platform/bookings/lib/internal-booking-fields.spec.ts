import {
  pickCancelBookingFields,
  stripInternalBookingFields,
} from "@/platform/bookings/lib/internal-booking-fields";

describe("internal booking fields", () => {
  it("removes the server-only fields from a booking body", () => {
    const stripped = stripInternalBookingFields({
      eventTypeId: 1,
      start: "2030-01-01T10:00:00Z",
      responses: { name: "A", email: "a@example.net" },
      noEmail: true,
      luckyUsers: [4],
      appsStatus: [],
      allRecurringDates: [],
      isFirstRecurringSlot: false,
      numSlotsToCheckForAvailability: 0,
      currentRecurringIndex: 5,
      thirdPartyRecurringEventId: "x",
      creationSource: "WEBAPP",
    });
    expect(stripped).toEqual({
      eventTypeId: 1,
      start: "2030-01-01T10:00:00Z",
      responses: { name: "A", email: "a@example.net" },
    });
  });

  it("passes only the public cancel fields on and always the uid of the route", () => {
    expect(
      pickCancelBookingFields(
        {
          id: 6646,
          uid: "other-booking",
          cancellationReason: "x",
          seatReferenceUid: "seat-1",
          cancelledBy: "host@example.com",
          skipCancellationReasonValidation: true,
          skipCalendarSyncTaskCancellation: true,
          internalNote: { id: 1 },
          noEmail: true,
        },
        "route-uid"
      )
    ).toEqual({
      uid: "route-uid",
      cancellationReason: "x",
      seatReferenceUid: "seat-1",
      allRemainingBookings: undefined,
      cancelSubsequentBookings: undefined,
      cancelledBy: "host@example.com",
    });
    expect(pickCancelBookingFields(undefined, "route-uid").uid).toBe("route-uid");
  });
});
