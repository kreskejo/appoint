import { ForbiddenException } from "@nestjs/common";

// Collaborators are plain objects below; mocking their modules keeps the built platform libraries out.
jest.mock("@/platform/bookings/2024-08-13/repositories/bookings.repository", () => ({
  BookingsRepository_2024_08_13: class {},
}));
jest.mock("@/platform/bookings/2024-08-13/services/booking-location-calendar-sync.service", () => ({
  BookingLocationCalendarSyncService_2024_08_13: class {},
}));
jest.mock("@/platform/bookings/2024-08-13/services/booking-location-integration.service", () => ({
  BookingLocationIntegrationService_2024_08_13: class {},
}));
jest.mock("@/platform/bookings/2024-08-13/services/booking-video.service", () => ({
  BookingVideoService_2024_08_13: class {},
}));
jest.mock("@/platform/bookings/2024-08-13/services/bookings.service", () => ({
  BookingsService_2024_08_13: class {},
}));
jest.mock("@/platform/bookings/2024-08-13/services/input.service", () => ({
  InputBookingsService_2024_08_13: class {},
}));
jest.mock("@/platform/event-types/event-types_2024_06_14/event-types.repository", () => ({
  EventTypesRepository_2024_06_14: class {},
}));
jest.mock("@/modules/event-types/services/event-type-access.service", () => ({
  EventTypeAccessService: class {},
}));
jest.mock("@/modules/users/users.repository", () => ({ UsersRepository: class {} }));

import { BookingLocationService_2024_08_13 } from "@/platform/bookings/2024-08-13/services/booking-location.service";

describe("BookingLocationService_2024_08_13.updateBookingLocation", () => {
  const attacker = { id: 2, isSystemAdmin: false } as never;
  const owner = { id: 1, isSystemAdmin: false } as never;
  const input = { location: { type: "address", address: "attacker street 1" } } as never;

  function setup(booking: object) {
    const bookingsRepository = {
      getBookingByUidWithUserAndEventDetails: jest.fn().mockResolvedValue(booking),
    };
    const calendarSyncService = { syncCalendarEvent: jest.fn() };
    const eventTypesRepository = { getEventTypeByIdWithOwnerAndTeam: jest.fn().mockResolvedValue(null) };
    const eventTypeAccessService = { userIsEventTypeAdminOrOwner: jest.fn().mockResolvedValue(false) };
    const service = new BookingLocationService_2024_08_13(
      bookingsRepository as never,
      {} as never,
      { findById: jest.fn().mockResolvedValue(null) } as never,
      {} as never,
      eventTypesRepository as never,
      eventTypeAccessService as never,
      {} as never,
      {} as never,
      calendarSyncService as never
    );
    return { service, calendarSyncService };
  }

  it("does not touch the host's calendar when the event type is gone and the caller is not the host", async () => {
    const { service, calendarSyncService } = setup({
      id: 10,
      uid: "b1",
      userId: 1,
      eventTypeId: null,
      eventType: null,
    });

    await expect(service.updateBookingLocation("b1", input, attacker)).rejects.toThrow(ForbiddenException);
    expect(calendarSyncService.syncCalendarEvent).not.toHaveBeenCalled();
  });

  it("does not touch the host's calendar when the event type row cannot be loaded", async () => {
    const { service, calendarSyncService } = setup({
      id: 10,
      uid: "b1",
      userId: 1,
      eventTypeId: 5,
      eventType: { id: 5 },
    });

    await expect(service.updateBookingLocation("b1", input, attacker)).rejects.toThrow(ForbiddenException);
    expect(calendarSyncService.syncCalendarEvent).not.toHaveBeenCalled();
  });

  it("still lets the host of the booking proceed when the event type is gone", async () => {
    const { service, calendarSyncService } = setup({
      id: 10,
      uid: "b1",
      userId: 1,
      eventTypeId: null,
      eventType: null,
    });

    // The later steps need an event type and stop there; the authorization step must not be what stops the host.
    await expect(service.updateBookingLocation("b1", input, owner)).rejects.not.toThrow(ForbiddenException);
    expect(calendarSyncService.syncCalendarEvent).toHaveBeenCalledWith(10, "attacker street 1");
  });
});
