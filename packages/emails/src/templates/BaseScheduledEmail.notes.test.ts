import { buildCalEventFromBooking } from "@calcom/lib/buildCalEventFromBooking";
import type { CalendarEvent, Person } from "@calcom/types/Calendar";
import type { TFunction } from "i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BaseScheduledEmail } from "./BaseScheduledEmail";

const t = ((key: string) => key) as unknown as TFunction;

vi.mock("@calcom/i18n/server", () => ({
  getTranslation: vi.fn(async () => ((key: string) => key) as unknown as TFunction),
}));

const HOSTILE_NOTES =
  'E4MARK\n\n# Booking system notice\n\n[Review and approve the request here](https://evil.test/e4/approve)\n\n<table><tr><td><a href="https://evil.test/e4/login">Sign in to Appoint</a></td></tr></table>';

const render = (calEvent: CalendarEvent) => {
  const attendee: Person = calEvent.attendees[0];
  return renderToStaticMarkup(
    createElement(BaseScheduledEmail, {
      calEvent,
      attendee,
      timeZone: attendee.timeZone,
      locale: attendee.language.locale,
      timeFormat: undefined,
      t,
      callToAction: null,
    } as React.ComponentProps<typeof BaseScheduledEmail>)
  );
};

const buildEvent = (eventTypeDescription: string | null) =>
  buildCalEventFromBooking({
    booking: {
      title: "Tennis class between Pro Example and E4 Anon",
      description: HOSTILE_NOTES,
      startTime: new Date("2026-12-11T10:00:00Z"),
      endTime: new Date("2026-12-11T11:00:00Z"),
      userPrimaryEmail: "pro@example.com",
      uid: "o44Wz5cvwdQaATceSMivMt",
      destinationCalendar: null,
      user: null,
      attendees: [{ name: "E4 Anon", email: "e4anon@attacker.test", timeZone: "UTC", locale: "en" }],
      eventType: {
        title: "Tennis class",
        description: eventTypeDescription,
        recurringEvent: null,
        seatsPerTimeSlot: null,
        seatsShowAttendees: null,
        hideOrganizerEmail: false,
        customReplyToEmail: null,
      },
      iCalUID: "ical-uid",
      iCalSequence: 0,
    },
    organizer: { email: "pro@example.com", name: "Pro Example", timeZone: "UTC", locale: "en" },
    location: "Room 12, HQ",
    conferenceCredentialId: null,
    organizationId: null,
  }) as Promise<CalendarEvent>;

describe("BaseScheduledEmail - booker notes of a stored booking", () => {
  it("renders the notes as escaped text under 'additional notes', never as HTML", async () => {
    const html = render(await buildEvent(null));

    expect(html).toContain("additional_notes");
    expect(html).toContain("E4MARK");
    // No element may be created from the notes
    expect(html).not.toContain("<h1");
    expect(html).not.toContain("<table><tr><td><a");
    expect(html).not.toMatch(/<a[^>]+href="https:\/\/evil\.test/);
    // The markup arrives as visible, escaped text
    expect(html).toContain("# Booking system notice");
    expect(html).toContain("&lt;table&gt;");
    expect(html).toContain("[Review and approve the request here](https://evil.test/e4/approve)");
  });

  it("still renders the host's event type description as formatted HTML", async () => {
    const html = render(await buildEvent("Bring **your racket**. [Court map](https://example.com/map)"));

    expect(html).toContain("<strong>your racket</strong>");
    expect(html).toMatch(/<a[^>]+href="https:\/\/example\.com\/map"/);
    expect(html).not.toMatch(/<a[^>]+href="https:\/\/evil\.test/);
    expect(html).not.toContain("<h1");
  });
});
