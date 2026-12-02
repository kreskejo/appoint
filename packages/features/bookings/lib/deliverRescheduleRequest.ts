import { getCalendar } from "@calcom/app-store/_utils/getCalendar";
import { FAKE_DAILY_CREDENTIAL } from "@calcom/app-store/dailyvideo/lib/VideoApiAdapter";
import {
  getDelegationCredentialOrRegularCredential,
  getUsersCredentialsIncludeServiceAccountKey,
} from "@calcom/app-store/delegationCredential";
import dayjs from "@calcom/dayjs";
import { sendRequestRescheduleEmailAndSMS } from "@calcom/emails/email-manager";
import { getCalEventResponses } from "@calcom/features/bookings/lib/getCalEventResponses";
import { BookingRepository } from "@calcom/features/bookings/repositories/BookingRepository";
import { deleteMeeting } from "@calcom/features/conferencing/lib/videoClient";
import getWebhooks from "@calcom/features/webhooks/lib/getWebhooks";
import {
  cancelNoShowTasksForBooking,
  deleteWebhookScheduledTriggers,
} from "@calcom/features/webhooks/lib/scheduleTrigger";
import sendPayload from "@calcom/features/webhooks/lib/sendOrSchedulePayload";
import { getTranslation } from "@calcom/i18n/server";
import { CalendarEventBuilder } from "@calcom/lib/builders/CalendarEvent/builder";
import { CalendarEventDirector } from "@calcom/lib/builders/CalendarEvent/director";
import getOrgIdFromMemberOrTeamId from "@calcom/lib/getOrgIdFromMemberOrTeamId";
import { getTeamIdFromEventType } from "@calcom/lib/getTeamIdFromEventType";
import { BookingWebhookFactory } from "@calcom/lib/server/service/BookingWebhookFactory";
import { prisma } from "@calcom/prisma";
import type { EventType, User } from "@calcom/prisma/client";
import type { WebhookTriggerEvents } from "@calcom/prisma/enums";
import { BookingStatus } from "@calcom/prisma/enums";
import type { EventTypeMetadata } from "@calcom/prisma/zod-utils";
import type { Person } from "@calcom/types/Calendar";
import type { TFunction } from "i18next";

type Recipient = Pick<User, "id" | "email" | "name" | "locale" | "timeZone"> & {
  username?: string | null;
  phoneNumber?: string | null;
};

export type RescheduleRequest = {
  bookingUid: string;
  user: Recipient;
  cancellationReason?: string;
  completed: string[];
};

export async function deliverRescheduleRequest(
  { bookingUid, user, cancellationReason }: RescheduleRequest,
  runStep: (key: string, deliver: () => Promise<unknown>) => Promise<void>
) {
  const bookingToReschedule = await new BookingRepository(prisma).findByUidIncludeEventTypeAndReferences({
    bookingUid,
  });
  if (
    bookingToReschedule.status !== BookingStatus.CANCELLED ||
    bookingToReschedule.userId !== user.id ||
    !bookingToReschedule.user
  ) {
    throw new Error("Booking is no longer awaiting rescheduling");
  }
  const event: Partial<EventType> = bookingToReschedule.eventType ?? {};
  await runStep("scheduled-webhooks", () => deleteWebhookScheduledTriggers({ booking: bookingToReschedule }));
  await runStep("no-show-tasks", () => cancelNoShowTasksForBooking({ bookingUid }));

  const [mainAttendee] = bookingToReschedule.attendees;
  // @NOTE: Should we assume attendees language?
  const tAttendees = await getTranslation(mainAttendee.locale ?? "en", "common");
  const usersToPeopleType = (users: Recipient[], selectedLanguage: TFunction): Person[] => {
    return users?.map((user) => {
      return {
        id: user.id,
        email: user.email || "",
        name: user.name || "",
        username: user?.username || "",
        language: { translate: selectedLanguage, locale: user.locale || "en" },
        timeZone: user?.timeZone,
        phoneNumber: user.phoneNumber,
      };
    });
  };

  const userTranslation = await getTranslation(user.locale ?? "en", "common");
  const [userAsPeopleType] = usersToPeopleType([user], userTranslation);
  const organizer = {
    ...userAsPeopleType,
    email: bookingToReschedule.userPrimaryEmail ?? userAsPeopleType.email,
  };

  const builder = new CalendarEventBuilder();
  const eventType = bookingToReschedule.eventType;
  builder.init({
    title: bookingToReschedule.title,
    bookerUrl: undefined,
    type: event?.slug ? event.slug : bookingToReschedule.title,
    startTime: bookingToReschedule.startTime.toISOString(),
    endTime: bookingToReschedule.endTime.toISOString(),
    hideOrganizerEmail: eventType?.hideOrganizerEmail,
    attendees: usersToPeopleType(bookingToReschedule.attendees, tAttendees),
    organizer,
    iCalUID: bookingToReschedule.iCalUID,
    iCalSequence: (bookingToReschedule.iCalSequence ?? 0) + 1,
    customReplyToEmail: bookingToReschedule.eventType?.customReplyToEmail,
    team: bookingToReschedule.eventType?.team
      ? {
          name: bookingToReschedule.eventType.team.name,
          id: bookingToReschedule.eventType.team.id,
          members: [],
        }
      : undefined,
  });

  const director = new CalendarEventDirector();
  director.setBuilder(builder);
  director.setExistingBooking(bookingToReschedule);
  if (cancellationReason) {
    director.setCancellationReason(cancellationReason);
  }
  if (Object.keys(event).length) {
    // Request Reschedule flow first cancels the booking and then reschedule email is sent. So, we need to allow reschedule for cancelled booking
    await director.buildForRescheduleEmail({ allowRescheduleForCancelledBooking: true });
  } else {
    await director.buildWithoutEventTypeForRescheduleEmail();
  }

  // Handling calendar and videos cancellation
  // This can set previous time as available, until virtual calendar is done
  // Credentials are only needed for references that still need a provider call.
  const owner = bookingToReschedule.user;
  let credentialsPromise: ReturnType<typeof getUsersCredentialsIncludeServiceAccountKey> | undefined;
  for (const ref of bookingToReschedule.references) {
    if (ref.deleted || !ref.uid || !(ref.type.endsWith("_calendar") || ref.type.endsWith("_video"))) continue;
    await runStep(`reference-${ref.id}`, async () => {
      credentialsPromise ??= getUsersCredentialsIncludeServiceAccountKey(owner);
      const credentials = await credentialsPromise;
      // Global video rooms have no per-user credential ID on their booking reference.
      const credential =
        ref.credentialId || ref.delegationCredentialId
          ? getDelegationCredentialOrRegularCredential({ credentials, id: ref })
          : (credentials.find((item) => item.type === ref.type) ??
            (ref.type === FAKE_DAILY_CREDENTIAL.type ? FAKE_DAILY_CREDENTIAL : null));
      if (!credential || credential.type !== ref.type)
        throw new Error("Booking reference credential unavailable");
      if (ref.type.endsWith("_calendar")) {
        const calendar = await getCalendar(credential);
        if (!calendar) throw new Error("Booking calendar unavailable");
        await calendar.deleteEvent(ref.uid, builder.calendarEvent, ref.externalCalendarId);
      } else {
        await deleteMeeting(credential, ref.uid);
      }
    });
  }

  // Team hosts are stored alongside guests in booking.attendees. Only participating hosts
  // receive the host notice, even when the event type has other eligible round-robin hosts.
  const responses = bookingToReschedule.responses;
  const guests =
    responses && typeof responses === "object" && !Array.isArray(responses) ? responses.guests : null;
  const excluded = new Set(
    [mainAttendee.email, organizer.email, owner.email].map((email) => email.toLowerCase())
  );
  if (Array.isArray(guests)) {
    for (const guest of guests) if (typeof guest === "string") excluded.add(guest.toLowerCase());
  }
  const participantEmails = bookingToReschedule.attendees
    .slice(1)
    .map(({ email }) => email)
    .filter((email) => !excluded.has(email.toLowerCase()));
  const teamHosts: (Person & { id: number })[] = [];
  if (eventType?.team && bookingToReschedule.eventTypeId && participantEmails.length) {
    const hosts = await prisma.host.findMany({
      where: {
        eventTypeId: bookingToReschedule.eventTypeId,
        user: { email: { in: participantEmails, mode: "insensitive" } },
      },
      select: { user: { select: { id: true, email: true } } },
    });
    const hostIds = new Map(
      [...builder.users, ...hosts.map(({ user }) => user)].map(({ id, email }) => [email.toLowerCase(), id])
    );
    for (const attendee of bookingToReschedule.attendees.slice(1)) {
      const email = attendee.email.toLowerCase();
      const id = hostIds.get(email);
      if (id === undefined || excluded.has(email)) continue;
      excluded.add(email);
      const locale = attendee.locale ?? "en";
      teamHosts.push({
        ...attendee,
        id,
        language: { locale, translate: await getTranslation(locale, "common") },
      });
    }
  }
  await sendRequestRescheduleEmailAndSMS(
    builder.calendarEvent,
    { rescheduleLink: builder.rescheduleLink },
    eventType?.metadata as EventTypeMetadata,
    runStep,
    teamHosts
  );

  const calEventResponses = getCalEventResponses({
    booking: bookingToReschedule,
    bookingFields: bookingToReschedule.eventType?.bookingFields ?? null,
  });

  const webhookFactory = new BookingWebhookFactory();
  const payload = webhookFactory.createCancelledEventPayload({
    bookingId: bookingToReschedule.id,
    title: bookingToReschedule.title,
    eventSlug: event.slug ?? null,
    description: bookingToReschedule.description,
    customInputs: bookingToReschedule.customInputs,
    responses: calEventResponses.responses,
    userFieldsResponses: calEventResponses.userFieldsResponses,
    startTime: bookingToReschedule.startTime ? dayjs(bookingToReschedule.startTime).format() : "",
    endTime: bookingToReschedule.endTime ? dayjs(bookingToReschedule.endTime).format() : "",
    organizer,
    attendees: usersToPeopleType(bookingToReschedule.attendees, tAttendees),
    uid: bookingToReschedule.uid,
    location: bookingToReschedule.location,
    destinationCalendar: bookingToReschedule.destinationCalendar,
    cancellationReason: [tAttendees("please_reschedule"), cancellationReason].filter(Boolean).join(" "),
    iCalUID: bookingToReschedule.iCalUID,
    ...(bookingToReschedule.smsReminderNumber && {
      smsReminderNumber: bookingToReschedule.smsReminderNumber,
    }),
    cancelledBy: user.email,
    eventTypeId: bookingToReschedule.eventTypeId,
    length: bookingToReschedule.eventType?.length ?? null,
    iCalSequence: builder.calendarEvent.iCalSequence,
    eventTitle: bookingToReschedule.eventType?.title ?? null,
    requestReschedule: true,
  });

  // Send webhook
  const eventTrigger: WebhookTriggerEvents = "BOOKING_CANCELLED";

  const teamId = await getTeamIdFromEventType({
    eventType: {
      team: { id: bookingToReschedule.eventType?.teamId ?? null },
      parentId: bookingToReschedule.eventType?.parentId ?? null,
    },
  });

  const triggerForUser = !teamId || (teamId && bookingToReschedule.eventType?.parentId);
  const userId = triggerForUser ? bookingToReschedule.userId : null;
  const orgId = await getOrgIdFromMemberOrTeamId({ memberId: userId, teamId });

  // Send Webhook call if hooked to BOOKING.CANCELLED
  const subscriberOptions = {
    userId,
    eventTypeId: bookingToReschedule.eventTypeId as number,
    triggerEvent: eventTrigger,
    teamId: teamId ? [teamId] : null,
    orgId,
  };
  const webhooks = await getWebhooks(subscriberOptions);

  for (const webhook of webhooks) {
    await runStep(`webhook-${webhook.id}`, async () => {
      const response = await sendPayload(
        webhook.secret,
        eventTrigger,
        new Date().toISOString(),
        webhook,
        payload
      );
      if (response && !response.ok) throw new Error("Webhook delivery failed");
    });
  }
}
