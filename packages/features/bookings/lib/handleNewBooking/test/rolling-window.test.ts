/**
 * The rolling window ("the next N bookable days") is checked when a booking is created, not only when
 * slots are shown.
 */
import {
  BookingLocations,
  createBookingScenario,
  getBooker,
  getDate,
  getGoogleCalendarCredential,
  getOrganizer,
  getScenarioData,
  mockCalendarToHaveNoBusySlots,
  TestData,
} from "@calcom/testing/lib/bookingScenario/bookingScenario";
import { getMockRequestDataForBooking } from "@calcom/testing/lib/bookingScenario/getMockRequestDataForBooking";
import { setupAndTeardown } from "@calcom/testing/lib/bookingScenario/setupAndTeardown";

import { describe, expect, test } from "vitest";

import { BookingStatus, PeriodType } from "@calcom/prisma/enums";

import { getNewBookingHandler } from "./getNewBookingHandler";

const timeout = process.env.CI ? 5000 : 20000;

describe("Rolling window on booking creation", () => {
  setupAndTeardown();

  async function createScenario(periodType: PeriodType) {
    const organizer = getOrganizer({
      name: "Organizer",
      email: "organizer@example.com",
      id: 101,
      // Every day of the week, so every day counts as bookable.
      schedules: [TestData.schedules.IstWorkHours],
      credentials: [getGoogleCalendarCredential()],
      selectedCalendars: [TestData.selectedCalendars.google],
    });
    await createBookingScenario(
      getScenarioData({
        eventTypes: [
          {
            id: 1,
            slotInterval: 30,
            length: 30,
            periodType,
            periodDays: 2,
            periodCountCalendarDays: true,
            users: [{ id: 101 }],
          },
        ],
        organizer,
        apps: [TestData.apps["google-calendar"], TestData.apps["daily-video"]],
      })
    );
    mockCalendarToHaveNoBusySlots("googlecalendar", {
      create: { uid: "ROLLING_WINDOW_UID" },
      update: { iCalUID: "ROLLING_WINDOW_UID", uid: "ROLLING_WINDOW_UID" },
    });
  }

  function bookingRequest(dateIncrement: number) {
    const booker = getBooker({ email: "booker@example.com", name: "Booker" });
    const { dateString } = getDate({ dateIncrement });
    return getMockRequestDataForBooking({
      data: {
        eventTypeId: 1,
        start: `${dateString}T05:00:00.000Z`,
        end: `${dateString}T05:30:00.000Z`,
        responses: {
          email: booker.email,
          name: booker.name,
          location: { optionValue: "", value: BookingLocations.CalVideo },
        },
      },
    });
  }

  test(
    "refuses a start time after the last bookable day of the window",
    async () => {
      const handleNewBooking = getNewBookingHandler();
      await createScenario(PeriodType.ROLLING_WINDOW);

      // The window ends with the second bookable day, which is tomorrow or the day after, depending on
      // whether slots are left today. Both dates lie beyond it, and inside the 61 days up to which a
      // window can reach at most (the only limit that was checked before).
      await expect(handleNewBooking({ bookingData: bookingRequest(3) })).rejects.toThrow(
        "booking_time_out_of_bounds_error"
      );
      await expect(handleNewBooking({ bookingData: bookingRequest(20) })).rejects.toThrow(
        "booking_time_out_of_bounds_error"
      );
    },
    timeout
  );

  test(
    "accepts a start time inside the window",
    async () => {
      const handleNewBooking = getNewBookingHandler();
      await createScenario(PeriodType.ROLLING_WINDOW);

      const booking = await handleNewBooking({ bookingData: bookingRequest(1) });
      expect(booking.status).toEqual(BookingStatus.ACCEPTED);
    },
    timeout
  );

  test(
    "does not touch event types without a rolling window",
    async () => {
      const handleNewBooking = getNewBookingHandler();
      await createScenario(PeriodType.UNLIMITED);

      const booking = await handleNewBooking({ bookingData: bookingRequest(20) });
      expect(booking.status).toEqual(BookingStatus.ACCEPTED);
    },
    timeout
  );
});
