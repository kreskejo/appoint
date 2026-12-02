import { TRPCError } from "@trpc/server";

/**
 * Bounds for one availability lookup. The computation is synchronous and grows faster than linearly with the
 * date range, so a single request must not be able to ask for years of slots or for hundreds of users.
 * The booking pages ask for one to two months and for a handful of users at most.
 */
export const MAX_SLOTS_RANGE_DAYS = 366;
export const MAX_SLOTS_USERNAMES = 30;
/** Shortest slot length a caller may ask for on a dynamic group event (regular events use their own lengths). */
export const MIN_DYNAMIC_EVENT_DURATION_MINUTES = 5;
export const MAX_EVENT_DURATION_MINUTES = 24 * 60;
/** Upper bound for the number of slots one `slots.isAvailable` call may ask about. */
export const MAX_IS_AVAILABLE_SLOTS = 500;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isSlotsRangeWithinBounds(startTime: string, endTime: string) {
  const start = new Date(startTime).getTime();
  const end = new Date(endTime).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return false;
  return end - start <= MAX_SLOTS_RANGE_DAYS * MS_PER_DAY;
}

/**
 * Shared guard of the availability service: it runs for the tRPC procedure and for every other caller of
 * AvailableSlotsService (API v2), whatever their own input validation looks like.
 */
export function assertSlotsInputWithinBounds(input: {
  startTime: string;
  endTime: string;
  usernameList?: string[] | string | null;
}) {
  if (!isSlotsRangeWithinBounds(input.startTime, input.endTime)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Invalid time range given - at most ${MAX_SLOTS_RANGE_DAYS} days can be requested at once`,
    });
  }
  const usernames = Array.isArray(input.usernameList) ? input.usernameList : [];
  if (usernames.length > MAX_SLOTS_USERNAMES) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `At most ${MAX_SLOTS_USERNAMES} users can be requested at once`,
    });
  }
}

/**
 * The slot length a caller asks for is only honoured when the event type offers it. Anything else (for
 * example "1" to get a slot for every minute) falls back to the event type's own length.
 */
export function getAllowedDuration({
  requestedDuration,
  eventLength,
  multipleDuration,
  isDynamic,
}: {
  requestedDuration: number | string | undefined | null;
  eventLength: number;
  multipleDuration?: number[] | null;
  isDynamic?: boolean;
}): number | undefined {
  if (requestedDuration === undefined || requestedDuration === null || requestedDuration === "") {
    return undefined;
  }
  const duration = Number(requestedDuration);
  if (!Number.isInteger(duration) || duration <= 0) return undefined;
  if (isDynamic) {
    return duration >= MIN_DYNAMIC_EVENT_DURATION_MINUTES && duration <= MAX_EVENT_DURATION_MINUTES
      ? duration
      : undefined;
  }
  if (duration === eventLength) return duration;
  return multipleDuration?.includes(duration) ? duration : undefined;
}
