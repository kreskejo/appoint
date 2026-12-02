/**
 * Rules for the postMessage channel between a booking page running in an iframe and the page embedding it.
 *
 * - Instructions (`ui`, `connect`, `parentKnowsIframeReady`, ...) are accepted from the embedder only, i.e.
 *   from `window.parent`, and only from the origin the embedder first spoke from.
 * - Events are sent to the embedder's origin once it is known.
 * - The deprecated events that used to carry the whole booking and event type are reduced to fields that
 *   don't identify the attendee.
 */

type MessageEventLike = Pick<MessageEvent, "source" | "origin">;

let embedderOrigin: string | null = null;

/**
 * Origin of the parent as reported by the browser (Chromium, Safari). Not available in Firefox, and a
 * browser may report "null" when it hides the value, so "null" counts as unknown.
 */
function getParentOriginFromBrowser(win: Window): string | null {
  try {
    const ancestorOrigins = win.location.ancestorOrigins;
    const parentOrigin = ancestorOrigins && ancestorOrigins.length > 0 ? ancestorOrigins[0] : null;
    return parentOrigin && parentOrigin !== "null" ? parentOrigin : null;
  } catch {
    return null;
  }
}

/**
 * True if the message was sent by the window that embeds this page. The origin of the embedder is pinned
 * with the first accepted message (or taken from the browser where available); later messages from the
 * same window but another origin are refused.
 */
export function isMessageFromEmbedder(e: MessageEventLike, win: Window = window): boolean {
  if (!e.source || e.source !== win.parent) {
    return false;
  }
  const knownOrigin = embedderOrigin ?? getParentOriginFromBrowser(win);
  if (knownOrigin !== null && e.origin !== knownOrigin) {
    return false;
  }
  embedderOrigin = e.origin;
  return true;
}

/**
 * targetOrigin for messages to the parent. "*" only as long as the embedder is unknown (before the
 * handshake in browsers without `ancestorOrigins`) or has an opaque origin, which can't be addressed.
 */
export function getTargetOriginForParent(win: Window = window): string {
  const knownOrigin = embedderOrigin ?? getParentOriginFromBrowser(win);
  if (!knownOrigin || knownOrigin === "null") {
    return "*";
  }
  return knownOrigin;
}

export function resetEmbedderOriginForTests() {
  embedderOrigin = null;
}

// Same information as the V2 events (`bookingSuccessfulV2`, ...), which are the documented ones.
const BOOKING_FIELDS_FOR_PARENT = [
  "id",
  "uid",
  "title",
  "startTime",
  "endTime",
  "eventTypeId",
  "status",
  "paid",
  "videoCallUrl",
] as const;

const EVENT_TYPE_FIELDS_FOR_PARENT = [
  "id",
  "slug",
  "title",
  "length",
  "price",
  "currency",
  "schedulingType",
  "requiresConfirmation",
  "isDynamic",
] as const;

const EVENTS_WITH_FULL_BOOKING = ["bookingSuccessful", "rescheduleBookingSuccessful", "bookingCancelled"];

function pick(value: unknown, fields: readonly string[]) {
  if (!value || typeof value !== "object") {
    return value === undefined ? undefined : null;
  }
  const source = value as Record<string, unknown>;
  const picked: Record<string, unknown> = {};
  for (const field of fields) {
    const fieldValue = source[field];
    // Only plain values. Nested objects are where attendees, responses and credentials references live.
    if (
      fieldValue === null ||
      typeof fieldValue === "string" ||
      typeof fieldValue === "number" ||
      typeof fieldValue === "boolean" ||
      fieldValue instanceof Date
    ) {
      picked[field] = fieldValue;
    }
  }
  return picked;
}

/**
 * The embedding page is an arbitrary third-party site. `bookingSuccessful`, `rescheduleBookingSuccessful`
 * and `bookingCancelled` were fired with the complete booking (attendees, their answers and notes, guests,
 * organizer's calendar references, one time password, ...) and the complete event type. Their `booking`
 * and `eventType` are cut down to non-personal fields before they leave the page; all other fields and
 * all other events are passed on unchanged.
 */
export function sanitizeEventDetailForParent<T extends { type?: unknown; data?: unknown }>(detail: T): T {
  if (
    !detail ||
    typeof detail.type !== "string" ||
    !EVENTS_WITH_FULL_BOOKING.includes(detail.type) ||
    !detail.data ||
    typeof detail.data !== "object"
  ) {
    return detail;
  }
  const data = detail.data as Record<string, unknown>;
  return {
    ...detail,
    data: {
      ...data,
      ...("booking" in data ? { booking: pick(data.booking, BOOKING_FIELDS_FOR_PARENT) } : {}),
      ...("eventType" in data ? { eventType: pick(data.eventType, EVENT_TYPE_FIELDS_FOR_PARENT) } : {}),
    },
  };
}
