import { HttpError } from "@calcom/lib/http-error";

/**
 * Upper bounds for what a single booking request may carry. They sit far above what the booking form
 * produces and exist so that one anonymous request cannot make the server mail hundreds of people or
 * push megabytes of text through the mail, calendar and webhook pipelines.
 */
export const MAX_BOOKING_GUESTS = 30;
export const MAX_BOOKING_NAME_LENGTH = 255;
export const MAX_BOOKING_EMAIL_LENGTH = 254;
export const MAX_BOOKING_LOCATION_LENGTH = 2048;
export const MAX_BOOKING_TEXT_RESPONSE_LENGTH = 10000;
export const MAX_BOOKING_RESPONSE_LIST_ITEMS = 100;
export const MAX_BOOKING_METADATA_KEYS = 50;
export const MAX_BOOKING_METADATA_KEY_LENGTH = 40;
export const MAX_BOOKING_METADATA_VALUE_LENGTH = 500;
export const MAX_BOOKING_DYNAMIC_USERS = 30;
export const MAX_BOOKING_SHORT_STRING_LENGTH = 255;

const tooLong = (what: string, max: number) =>
  new HttpError({ statusCode: 400, message: `${what} must not be longer than ${max} characters` });

function assertStringWithin(value: unknown, what: string, max: number) {
  if (typeof value === "string" && value.length > max) {
    throw tooLong(what, max);
  }
}

function assertResponseValueWithin(value: unknown, what: string, depth = 0): void {
  if (typeof value === "string") {
    assertStringWithin(value, what, MAX_BOOKING_TEXT_RESPONSE_LENGTH);
    return;
  }
  if (value === null || typeof value !== "object") return;
  if (depth >= 2) {
    throw new HttpError({ statusCode: 400, message: `${what} is nested too deeply` });
  }
  const items = Array.isArray(value) ? value : Object.values(value);
  if (items.length > MAX_BOOKING_RESPONSE_LIST_ITEMS) {
    throw new HttpError({
      statusCode: 400,
      message: `${what} must not have more than ${MAX_BOOKING_RESPONSE_LIST_ITEMS} entries`,
    });
  }
  for (const item of items) {
    assertResponseValueWithin(item, what, depth + 1);
  }
}

type BookingInputToCheck = {
  responses?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  user?: string | string[] | null;
  // Legacy top-level props still accepted by the API schema
  name?: unknown;
  email?: unknown;
  guests?: unknown;
  notes?: unknown;
  location?: unknown;
  rescheduleReason?: unknown;
  [key: string]: unknown;
};

/**
 * Throws a 400 when a booking request exceeds the bounds above. Runs on the parsed request body, before any
 * of the values reaches a regular expression, a mail template or the database.
 */
export function assertBookingInputWithinLimits(body: BookingInputToCheck) {
  const responses = body.responses ?? {};

  const guests = responses.guests ?? body.guests;
  if (Array.isArray(guests) && guests.length > MAX_BOOKING_GUESTS) {
    throw new HttpError({
      statusCode: 400,
      message: `A booking can have at most ${MAX_BOOKING_GUESTS} guests`,
    });
  }
  if (Array.isArray(guests)) {
    for (const guest of guests) assertStringWithin(guest, "A guest email", MAX_BOOKING_EMAIL_LENGTH);
  }

  const name = responses.name ?? body.name;
  if (typeof name === "string") {
    assertStringWithin(name, "The name", MAX_BOOKING_NAME_LENGTH);
  } else if (name && typeof name === "object") {
    const { firstName, lastName } = name as { firstName?: unknown; lastName?: unknown };
    assertStringWithin(firstName, "The first name", MAX_BOOKING_NAME_LENGTH);
    assertStringWithin(lastName, "The last name", MAX_BOOKING_NAME_LENGTH);
  }

  assertStringWithin(responses.email ?? body.email, "The email", MAX_BOOKING_EMAIL_LENGTH);

  const location = responses.location ?? body.location;
  if (typeof location === "string") {
    assertStringWithin(location, "The location", MAX_BOOKING_LOCATION_LENGTH);
  } else if (location && typeof location === "object") {
    const { value, optionValue } = location as { value?: unknown; optionValue?: unknown };
    assertStringWithin(value, "The location", MAX_BOOKING_LOCATION_LENGTH);
    assertStringWithin(optionValue, "The location", MAX_BOOKING_LOCATION_LENGTH);
  }

  for (const legacyKey of ["notes", "rescheduleReason"] as const) {
    assertStringWithin(body[legacyKey], `The field ${legacyKey}`, MAX_BOOKING_TEXT_RESPONSE_LENGTH);
  }

  for (const [fieldName, value] of Object.entries(responses)) {
    if (fieldName.length > MAX_BOOKING_SHORT_STRING_LENGTH) {
      throw tooLong("A response field name", MAX_BOOKING_SHORT_STRING_LENGTH);
    }
    // Field names come from the request; only a bounded prefix goes into the message.
    assertResponseValueWithin(value, `The answer to "${fieldName.slice(0, 60)}"`);
  }

  const metadata = body.metadata ?? {};
  const metadataEntries = Object.entries(metadata);
  if (metadataEntries.length > MAX_BOOKING_METADATA_KEYS) {
    throw new HttpError({
      statusCode: 400,
      message: `Booking metadata can have at most ${MAX_BOOKING_METADATA_KEYS} keys`,
    });
  }
  for (const [key, value] of metadataEntries) {
    assertStringWithin(key, "A metadata key", MAX_BOOKING_METADATA_KEY_LENGTH);
    assertStringWithin(value, "A metadata value", MAX_BOOKING_METADATA_VALUE_LENGTH);
  }

  const users = Array.isArray(body.user)
    ? body.user
    : typeof body.user === "string"
      ? body.user.split("+")
      : [];
  if (users.length > MAX_BOOKING_DYNAMIC_USERS) {
    throw new HttpError({
      statusCode: 400,
      message: `A booking can address at most ${MAX_BOOKING_DYNAMIC_USERS} users`,
    });
  }

  for (const key of [
    "eventTypeSlug",
    "rescheduleUid",
    "recurringEventId",
    "bookingUid",
    "seatReferenceUid",
    "hashedLink",
    "language",
    "teamMemberEmail",
    "verificationCode",
  ]) {
    assertStringWithin(body[key], `The field ${key}`, MAX_BOOKING_SHORT_STRING_LENGTH);
  }
}
