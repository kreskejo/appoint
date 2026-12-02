import dayjs from "@calcom/dayjs";
import { ErrorCode } from "@calcom/lib/errorCodes";
import { HttpError } from "@calcom/lib/http-error";
import type { EventType } from "@calcom/prisma/client";
import { PeriodType } from "@calcom/prisma/enums";

/**
 * A rolling window of N days ends with the Nth bookable day counted from today. A start time lies beyond it
 * when N bookable days come before its day. Mirrors `getRollingWindowEndDate`: without calendar days only
 * weekdays count, except today, which always does.
 *
 * All dates are days in the booker's timezone, written as YYYY-MM-DD.
 */
export function isDayBeyondRollingWindow({
  bookableDates,
  requestedDate,
  today,
  periodDays,
  periodCountCalendarDays,
}: {
  bookableDates: string[];
  requestedDate: string;
  today: string;
  periodDays: number;
  periodCountCalendarDays: boolean | null;
}) {
  if (requestedDate <= today) return false;
  if (periodDays <= 0) return true;

  const isCounted = (date: string) => {
    if (periodCountCalendarDays || date === today) return true;
    const weekday = dayjs.utc(date).day();
    return weekday !== 0 && weekday !== 6;
  };
  const bookableDaysBefore = new Set(
    bookableDates.filter((date) => date >= today && date < requestedDate && isCounted(date))
  );
  return bookableDaysBefore.size >= periodDays;
}

type RollingWindowEventType = Pick<EventType, "id" | "periodType" | "periodDays" | "periodCountCalendarDays">;

/**
 * Checks the rolling window ("the next N bookable days") when a booking is created. The booking page only
 * offers slots inside the window, but a request can name any start time. Which days are bookable is asked
 * of the same service that fills the booking page, for the days before the requested one.
 */
export async function validateBookingTimeIsWithinRollingWindow({
  eventType,
  start,
  timeZone,
  isTeamEventType,
  rescheduleUid,
}: {
  eventType: RollingWindowEventType;
  start: string;
  timeZone: string;
  isTeamEventType: boolean;
  rescheduleUid?: string | null;
}) {
  if (eventType.periodType !== PeriodType.ROLLING_WINDOW || !eventType.id) return;

  const now = dayjs();
  const startOfRequestedDay = dayjs(start).tz(timeZone).startOf("day");
  const today = now.tz(timeZone).format("YYYY-MM-DD");
  const requestedDate = startOfRequestedDay.format("YYYY-MM-DD");
  // Today is always inside the window; times in the past are refused elsewhere.
  if (requestedDate <= today) return;

  const periodDays = eventType.periodDays ?? 0;
  let bookableDates: string[] = [];
  if (periodDays > 0) {
    // Loaded here: the slot service itself builds on the booking code.
    const { getAvailableSlotsService } = await import("@calcom/features/di/containers/AvailableSlots");
    const { slots } = await getAvailableSlotsService().getAvailableSlots({
      input: {
        eventTypeId: eventType.id,
        startTime: now.toISOString(),
        endTime: startOfRequestedDay.toISOString(),
        timeZone,
        isTeamEvent: isTeamEventType,
        rescheduleUid: rescheduleUid ?? null,
        orgSlug: null,
      },
    });
    bookableDates = Object.entries(slots)
      .filter(([, slotsOfDay]) => slotsOfDay.length > 0)
      .map(([date]) => date);
  }

  if (
    isDayBeyondRollingWindow({
      bookableDates,
      requestedDate,
      today,
      periodDays,
      periodCountCalendarDays: eventType.periodCountCalendarDays,
    })
  ) {
    throw new HttpError({ statusCode: 400, message: ErrorCode.BookingTimeOutOfBounds });
  }
}
