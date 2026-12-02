import { EMAIL_FROM_NAME } from "@calcom/lib/constants";
import type { CalendarEvent, Person } from "@calcom/types/Calendar";

import generateIcsFile, { GenerateIcsRole } from "../lib/generateIcsFile";
import renderEmail from "../src/renderEmail";
import OrganizerScheduledEmail from "./organizer-scheduled-email";

export default class OrganizerRequestedToRescheduleEmail extends OrganizerScheduledEmail {
  constructor(calEvent: CalendarEvent, _metadata: { rescheduleLink: string }, teamMember?: Person) {
    super({ calEvent, teamMember });
    this.t = (teamMember ?? calEvent.organizer).language.translate;
  }
  protected getTimezone() {
    return this.teamMember?.timeZone ?? super.getTimezone();
  }

  protected getLocale() {
    return this.teamMember?.language.locale ?? super.getLocale();
  }

  protected async getNodeMailerPayload(): Promise<Record<string, unknown>> {
    const recipient = this.teamMember ?? this.calEvent.organizer;

    return {
      icalEvent: generateIcsFile({
        calEvent: this.calEvent,
        role: GenerateIcsRole.ORGANIZER,
        status: "CANCELLED",
      }),
      from: `${EMAIL_FROM_NAME} <${this.getMailerOptions().from}>`,
      to: recipient.email,
      subject: `${this.t("rescheduled_event_type_subject", {
        eventType: this.calEvent.type,
        name: this.calEvent.attendees[0].name,
        date: this.getFormattedDate(),
      })}`,
      html: await renderEmail("OrganizerRequestedToRescheduleEmail", {
        calEvent: this.calEvent,
        attendee: recipient,
        teamMember: this.teamMember,
      }),
      text: this.getTextBody(
        this.t("request_reschedule_title_organizer", {
          attendee: this.calEvent.attendees[0].name,
        }),
        this.t("request_reschedule_subtitle_organizer", {
          attendee: this.calEvent.attendees[0].name,
        })
      ),
    };
  }
}
