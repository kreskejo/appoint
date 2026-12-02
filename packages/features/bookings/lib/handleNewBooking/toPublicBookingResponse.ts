type UnknownRecord = Record<string, unknown>;

const PUBLIC_USER_KEYS = ["uuid", "name", "username", "timeZone", "isPlatformManaged"] as const;

export type PublicBookingResponseContext = {
  /** E-mail of the person the response goes to. */
  bookerEmail: string;
  seatsPerTimeSlot?: number | null;
  seatsShowAttendees?: boolean | null;
  hideOrganizerEmail?: boolean | null;
};

/**
 * What a booking request answers with goes to the booker – an anonymous browser, an embed on a third-party
 * site or an API client – not to the organizer. The object is assembled from database rows, so everything that
 * is not meant for the booker is removed here in one place:
 *
 * - `oneTimePassword`: the organizer's confirm/reject token (it is mailed to the organizer only);
 * - `user`: reduced to the public columns, never the whole row, and never the e-mail address;
 * - `references`: credential ids, the organizer's calendar id and the host-side meeting password;
 * - `payment`: the rows are not needed by any client (`paymentUid` is returned separately);
 * - `attendees`: on seated events that hide their attendees only the booker's own entry;
 * - `responses`: withheld on seated events, where the booking row is shared by all seat holders;
 * - `userPrimaryEmail`: withheld when the event type hides the organizer's e-mail.
 *
 * The shape of the object is kept (same keys, nulled or narrowed values) so that existing clients keep working.
 */
export function toPublicBookingResponse<T extends object>(
  response: T,
  context: PublicBookingResponseContext
): T {
  const result = { ...response } as UnknownRecord;

  if ("oneTimePassword" in result) result.oneTimePassword = null;

  if (result.user && typeof result.user === "object") {
    const user = result.user as UnknownRecord;
    const publicUser: UnknownRecord = { email: null };
    for (const key of PUBLIC_USER_KEYS) {
      if (key in user) publicUser[key] = user[key];
    }
    result.user = publicUser;
  }

  if (Array.isArray(result.references)) {
    result.references = (result.references as UnknownRecord[]).map((reference) => {
      const publicReference: UnknownRecord = { ...reference };
      for (const key of ["credentialId", "delegationCredentialId", "meetingPassword", "externalCalendarId"]) {
        if (key in publicReference) publicReference[key] = null;
      }
      return publicReference;
    });
  }

  if (Array.isArray(result.payment)) result.payment = [];

  if (Array.isArray(result.attendees) && context.seatsPerTimeSlot && !context.seatsShowAttendees) {
    const bookerEmail = context.bookerEmail.trim().toLowerCase();
    result.attendees = (result.attendees as { email?: string | null }[]).filter(
      (attendee) => (attendee.email ?? "").trim().toLowerCase() === bookerEmail
    );
  }

  // A seated booking is shared by all seat holders; its `responses` are not the caller's own answers.
  if (context.seatsPerTimeSlot && "responses" in result) result.responses = null;

  if (context.hideOrganizerEmail && "userPrimaryEmail" in result) result.userPrimaryEmail = null;

  return result as T;
}
