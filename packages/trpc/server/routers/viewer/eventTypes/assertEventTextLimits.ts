import {
  MAX_EVENT_NAME_TEMPLATE_LENGTH,
  validateCustomEventName,
} from "@calcom/features/eventtypes/lib/eventNaming";
import { TRPCError } from "@trpc/server";

/**
 * Longest event type description that is stored. The description is converted from markdown on every view
 * of the public booking page and in every booking mail, so its size is paid for by anonymous requests.
 */
export const MAX_EVENT_DESCRIPTION_LENGTH = 10_000;

/**
 * Bounds the texts of an event type that are processed again on every booking and page view. API v2 calls
 * the handlers directly, without the tRPC input schema, so the check lives in the handlers.
 */
export function assertEventTextLimits(input: { eventName?: unknown; description?: unknown }) {
  if (typeof input.eventName === "string" && input.eventName.length > MAX_EVENT_NAME_TEMPLATE_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `The event name may hold at most ${MAX_EVENT_NAME_TEMPLATE_LENGTH} characters`,
    });
  }
  if (typeof input.description === "string" && input.description.length > MAX_EVENT_DESCRIPTION_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `The description may hold at most ${MAX_EVENT_DESCRIPTION_LENGTH} characters`,
    });
  }
}

/**
 * The check the event type form runs in the browser: a custom event name may only use known variables and
 * the names of the event type's booking fields. Only a name that changes is checked, so an event type
 * whose stored name refers to a field that was removed since can still be saved.
 */
export function assertCustomEventNameIsValid({
  eventName,
  storedEventName,
  bookingFields,
}: {
  eventName: unknown;
  storedEventName: string | null | undefined;
  bookingFields: unknown;
}) {
  if (typeof eventName !== "string" || !eventName || eventName === storedEventName) return;

  const fieldNames: Record<string, true> = {};
  if (Array.isArray(bookingFields)) {
    for (const field of bookingFields) {
      const name = (field as { name?: unknown } | null)?.name;
      if (typeof name === "string") fieldNames[name] = true;
    }
  }

  const result = validateCustomEventName(eventName, fieldNames);
  if (result !== true) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `The event name uses an unknown variable: ${String(result).slice(0, 100)}`,
    });
  }
}
