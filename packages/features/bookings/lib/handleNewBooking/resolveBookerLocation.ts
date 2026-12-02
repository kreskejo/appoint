import {
  DailyLocationType,
  getLocationByType,
  type LocationObject,
  OrganizerDefaultConferencingAppType,
} from "@calcom/app-store/locations";
import { HttpError } from "@calcom/lib/http-error";

import { MAX_BOOKING_LOCATION_LENGTH } from "./bookingInputLimits";

const invalidLocation = () =>
  new HttpError({ statusCode: 400, message: "The selected location is not available for this event type" });

// "https://…", "integrations:…", "javascript:…", "//host", "www.…" – anything a mail or calendar client would
// treat as a link or that the booking flow would treat as a location type.
// Shape only; whether the number is valid is checked with the booking fields.
const LOOKS_LIKE_PHONE_NUMBER = /^\+?[0-9 ().-]{5,25}$/;
const LOOKS_LIKE_LINK_OR_TYPE = /^\s*(?:[a-z][a-z0-9+.-]*:|\/\/|www\.)/i;

/**
 * Turns the `location` answer of a booking request into the value the booking flow works with.
 *
 * The organizer decides where a meeting takes place. A booker may only
 * - pick one of the location types the event type offers, and
 * - supply an own value (phone number, address, free text) for the types that ask the attendee for one.
 * Everything else is refused, so a booker cannot replace the meeting link or the address of an event type.
 *
 * Event types without any configured location (and dynamic group events) are a legacy/API case: they fall back to the default video
 * app. For them a plain-text location is still accepted, but nothing that looks like a link or a location type.
 */
export function resolveBookerLocation({
  location,
  eventLocations,
  allowUnlistedLocation = false,
}: {
  location: { value?: string | null; optionValue?: string | null } | undefined | null;
  eventLocations: LocationObject[] | null | undefined;
  /** Only for trusted callers that set the location on behalf of the organizer. */
  allowUnlistedLocation?: boolean;
}): string {
  if (!location) return "";

  const value = location.value ?? "";
  const optionValue = location.optionValue ?? "";

  if (value.length > MAX_BOOKING_LOCATION_LENGTH || optionValue.length > MAX_BOOKING_LOCATION_LENGTH) {
    throw new HttpError({
      statusCode: 400,
      message: `The location must not be longer than ${MAX_BOOKING_LOCATION_LENGTH} characters`,
    });
  }

  if (value === OrganizerDefaultConferencingAppType) return value;
  if (!value && !optionValue) return "";
  if (allowUnlistedLocation) return optionValue || value;

  const offeredLocations = eventLocations ?? [];
  const offeredLocation = offeredLocations.find((eventLocation) => eventLocation.type === value);

  if (offeredLocation) {
    const locationType = getLocationByType(value);
    // Only the types that ask the attendee for a value take one from the request.
    if (locationType?.attendeeInputType) {
      return optionValue || value;
    }
    return value;
  }

  const candidate = optionValue || value;

  // Older clients send the value the organizer configured instead of its type.
  const isConfiguredValue = offeredLocations.some((eventLocation) =>
    [eventLocation.link, eventLocation.address, eventLocation.hostPhoneNumber].some(
      (configured) => !!configured && configured === candidate
    )
  );
  if (isConfiguredValue) return candidate;

  // Older clients (and a prefilled reschedule) send the attendee's own value without naming its type. That
  // is fine as long as the event type offers a location that takes such a value from the attendee.
  const offeredAttendeeInputs = new Set(
    offeredLocations.map((eventLocation) => getLocationByType(eventLocation.type)?.attendeeInputType)
  );
  if (offeredAttendeeInputs.has("attendeeAddress") || offeredAttendeeInputs.has("somewhereElse")) {
    return candidate;
  }
  if (offeredAttendeeInputs.has("phone") && LOOKS_LIKE_PHONE_NUMBER.test(candidate)) return candidate;

  if (offeredLocations.length === 0) {
    if (candidate === DailyLocationType) return candidate;
    // A conferencing app that creates its own meeting link: nothing in it is chosen by the booker.
    const candidateType = getLocationByType(candidate);
    if (candidateType && !candidateType.default && candidateType.linkType === "dynamic") return candidate;
    if (!LOOKS_LIKE_LINK_OR_TYPE.test(candidate)) return candidate;
  }

  throw invalidLocation();
}
