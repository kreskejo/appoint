/**
 * Whether a booking request may carry a location the event type does not offer (see
 * BookingsService_2024_08_13.mayUseUnlistedLocation). Only the deprecated string form is concerned: the
 * API documents `meetingUrl` and a plain string as `location` as a way to give one booking a meeting
 * address of its own, and existing clients send it without authentication. The object form is always
 * checked against the locations of the event type.
 */
export function isUnlistedLocationAllowed(args: { location: unknown }): boolean {
  return typeof args.location === "string" && args.location.length > 0;
}
