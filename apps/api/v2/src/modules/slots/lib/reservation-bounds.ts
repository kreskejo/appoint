import { BadRequestException } from "@nestjs/common";

/**
 * Nobody books further ahead than this. The web app draws the line at five years; API clients and this
 * repository's own e2e fixtures use dates decades ahead, and what the rule is there for is the size of
 * the reserved range, not its distance, so the API is generous here.
 */
export const MAX_RESERVATION_DAYS_AHEAD = 30 * 366;

/**
 * A reservation is busy time for the hosts of the event type, on all of their event types. It has to be
 * one concrete slot of the event type: a length the event type offers, not over, and not decades away. A
 * free range would hide a host's whole calendar with one anonymous request. Same rule as the web app's
 * `slots.reserveSlot`.
 */
export function assertIsSingleSlotOfEventType(args: {
  slotUtcStartDate: string | Date;
  slotUtcEndDate: string | Date;
  eventLength: number;
  multipleDuration?: number[] | null;
  now?: number;
}) {
  const start = new Date(args.slotUtcStartDate).getTime();
  const end = new Date(args.slotUtcEndDate).getTime();

  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    throw new BadRequestException("The slot needs a valid start and an end after the start.");
  }

  const durationInMinutes = (end - start) / 60000;
  const offered =
    durationInMinutes === args.eventLength || !!args.multipleDuration?.includes(durationInMinutes);
  if (!offered) {
    throw new BadRequestException("The reserved slot must have a length the event type offers.");
  }

  const now = args.now ?? Date.now();
  if (end < now || start > now + MAX_RESERVATION_DAYS_AHEAD * 24 * 60 * 60 * 1000) {
    throw new BadRequestException("The reserved slot is outside the bookable time.");
  }
}
