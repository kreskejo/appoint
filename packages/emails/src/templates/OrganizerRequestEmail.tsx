import { WEBAPP_URL } from "@calcom/lib/constants";
import {
  type BookingLinkAction,
  createBookingLinkToken,
  getBookingLinkExpiry,
} from "@calcom/lib/bookingLinkToken";

import { CallToAction, Separator, CallToActionTable } from "../components";
import { OrganizerScheduledEmail } from "./OrganizerScheduledEmail";

export const OrganizerRequestEmail = (props: React.ComponentProps<typeof OrganizerScheduledEmail>) => {
  // One token per action: each is authenticated, bound to this booking and action, and expires. The
  // platform URLs are not part of it; /api/link reads them from the OAuth client's record.
  const expiresAt = getBookingLinkExpiry(props.calEvent.endTime);
  const actionHref = (action: BookingLinkAction) => {
    const token = createBookingLinkToken({
      action,
      bookingUid: props.calEvent.uid ?? "",
      userId: Number(props.calEvent.organizer.id),
      expiresAt,
      platformClientId: props.calEvent.platformClientId,
      key: process.env.CALENDSO_ENCRYPTION_KEY || "",
    });
    //TODO: We should switch to using org domain if available
    return `${WEBAPP_URL}/api/link/?token=${encodeURIComponent(token)}&action=${action}`;
  };
  return (
    <OrganizerScheduledEmail
      title={
        props.title || props.calEvent.recurringEvent?.count
          ? "event_awaiting_approval_recurring"
          : "event_awaiting_approval"
      }
      subtitle={<>{props.calEvent.organizer.language.translate("someone_requested_an_event")}</>}
      headerType="calendarCircle"
      subject="event_awaiting_approval_subject"
      callToAction={
        <CallToActionTable>
          <CallToAction
            label={props.calEvent.organizer.language.translate("confirm")}
            href={actionHref("accept")}
            startIconName="confirmIcon"
          />
          <Separator />
          <CallToAction
            label={props.calEvent.organizer.language.translate("reject")}
            href={actionHref("reject")}
            startIconName="rejectIcon"
            secondary
          />
        </CallToActionTable>
      }
      {...props}
    />
  );
};
