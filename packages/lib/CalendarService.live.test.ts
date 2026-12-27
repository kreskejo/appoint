import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/**
 * Runs the CalDAV calendar service against a real server. Skipped unless a server is named:
 *
 *   CALDAV_LIVE_URL=http://127.0.0.1:21180/dav/cal CALDAV_LIVE_USER=cal@appoint.test \
 *   CALDAV_LIVE_PASSWORD_FILE=/path/to/file yarn vitest run packages/lib/CalendarService.live.test.ts
 *
 * The password is read from a file so that it does not end up in the shell history or the process list.
 * The test creates and removes its own objects in the account's calendars. Use a throwaway account.
 *
 * It is the check a change of the CalDAV library (tsdav) needs: the unit tests replace the library, so
 * they cannot show how a server answers the requests a new version sends.
 */
const { CALDAV_LIVE_URL, CALDAV_LIVE_USER, CALDAV_LIVE_PASSWORD_FILE } = process.env;
const live = Boolean(CALDAV_LIVE_URL && CALDAV_LIVE_USER && CALDAV_LIVE_PASSWORD_FILE);

// The shared test setup replaces `fetch` with a mock, and this test is about the real answers. The mock
// has to go before the CalDAV library is loaded, because the library keeps the `fetch` it finds then.
vi.hoisted(() => {
  if (process.env.CALDAV_LIVE_URL) {
    (globalThis as { fetchMock?: { disableMocks: () => void } }).fetchMock?.disableMocks();
  }
});

vi.mock("@calcom/lib/logger", () => ({
  default: {
    getSubLogger: () => ({ debug: vi.fn(), error: vi.fn(), warn: vi.fn() }),
    error: vi.fn(),
  },
}));

vi.mock("@calcom/lib/crypto", () => ({
  symmetricDecrypt: vi.fn().mockImplementation((text) => (typeof text === "object" ? JSON.stringify(text) : text)),
}));

import type { CalendarServiceEvent, IntegrationCalendar } from "@calcom/types/Calendar";
import BaseCalendarService from "./CalendarService";

const password = live ? readFileSync(CALDAV_LIVE_PASSWORD_FILE as string, "utf8").trim() : "";

class LiveCalendarService extends BaseCalendarService {
  constructor() {
    super(
      {
        id: 1,
        type: "caldav_calendar",
        delegationCredentialId: null,
        user: { email: "host@example.com" },
        userId: 1,
        teamId: null,
        appId: "caldav",
        invalid: false,
        key: { username: CALDAV_LIVE_USER, password, url: CALDAV_LIVE_URL },
      } as never,
      "caldav_calendar",
      CALDAV_LIVE_URL
    );
  }
}

const authorization = `Basic ${Buffer.from(`${CALDAV_LIVE_USER}:${password}`).toString("base64")}`;
const run = Date.now().toString(36);
const BOOKING_UID = `appoint-live-booking-${run}`;
const SERIES_UID = `appoint-live-series-${run}`;

const booking = (startTime: string, endTime: string): CalendarServiceEvent => ({
  type: "caldav",
  uid: BOOKING_UID,
  title: "Live test booking",
  startTime,
  endTime,
  organizer: {
    name: "Host",
    email: "host@example.com",
    timeZone: "Europe/Berlin",
    language: { translate: ((key: string) => key) as never, locale: "en" },
  },
  attendees: [],
  calendarDescription: "",
});

// A weekly series that began three weeks before the window that is asked for, written in local time.
// Mondays 09:00 to 09:30 in Berlin, which is 08:00 UTC in winter.
const series = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//Appoint//live test//EN",
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Berlin",
  "BEGIN:STANDARD",
  "DTSTART:19701025T030000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "TZOFFSETFROM:+0200",
  "TZOFFSETTO:+0100",
  "END:STANDARD",
  "BEGIN:DAYLIGHT",
  "DTSTART:19700329T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0200",
  "END:DAYLIGHT",
  "END:VTIMEZONE",
  "BEGIN:VEVENT",
  `UID:${SERIES_UID}`,
  "DTSTAMP:20270101T000000Z",
  "DTSTART;TZID=Europe/Berlin:20270104T090000",
  "DTEND;TZID=Europe/Berlin:20270104T093000",
  "RRULE:FREQ=WEEKLY;COUNT=10",
  "SUMMARY:Weekly series",
  "END:VEVENT",
  "END:VCALENDAR",
  "",
].join("\r\n");

const WINDOW = { dateFrom: "2027-01-25T00:00:00Z", dateTo: "2027-02-01T00:00:00Z" };
const SERIES_IN_WINDOW = { start: "2027-01-25T08:00:00.000Z", end: "2027-01-25T08:30:00.000Z" };

const normalise = (busy: { start: Date | string; end: Date | string }[]) =>
  busy
    .map(({ start, end }) => ({ start: new Date(start).toISOString(), end: new Date(end).toISOString() }))
    .sort((a, b) => a.start.localeCompare(b.start));

describe.skipIf(!live)("CalDAV calendar service against a real server", () => {
  it("lists, books, reads busy times, moves and removes an event", async () => {
    const service = new LiveCalendarService();

    const calendars = await service.listCalendars();
    expect(calendars.length).toBeGreaterThan(0);
    // Choose a later calendar when possible so that rescheduling must look past the first one.
    const calendar = calendars[calendars.length - 1];
    const selectedCalendars = [
      { externalId: calendar.externalId, integration: "caldav_calendar" },
    ] as IntegrationCalendar[];
    const busy = async () => normalise(await service.getAvailability({ ...WINDOW, selectedCalendars } as never));

    const seriesUrl = `${calendar.externalId}${SERIES_UID}.ics`;
    try {
      const before = await busy();

      const put = await fetch(seriesUrl, {
        method: "PUT",
        headers: { authorization, "content-type": "text/calendar; charset=utf-8", "if-none-match": "*" },
        body: series,
      });
      expect(put.ok, `PUT answered ${put.status}`).toBe(true);
      // Only the one occurrence inside the window counts, at its time in UTC.
      expect(await busy()).toEqual(normalise([...before, SERIES_IN_WINDOW]));

      // Without a destination the service writes to every calendar on the account.
      const event = booking("2027-01-27T13:00:00Z", "2027-01-27T13:45:00Z");
      event.destinationCalendar = [
        {
          id: 1,
          credentialId: 1,
          userId: 1,
          integration: "caldav_calendar",
          externalId: calendar.externalId,
          primaryEmail: null,
          eventTypeId: null,
          delegationCredentialId: null,
          customCalendarReminder: null,
          createdAt: null,
          updatedAt: null,
        },
      ];
      const created = await service.createEvent(event, 1);
      expect(created.uid).toBe(BOOKING_UID);
      expect(await busy()).toEqual(
        normalise([
          ...before,
          SERIES_IN_WINDOW,
          { start: "2027-01-27T13:00:00.000Z", end: "2027-01-27T13:45:00.000Z" },
        ])
      );

      const updated = await service.updateEvent(
        BOOKING_UID,
        booking("2027-01-28T15:00:00Z", "2027-01-28T15:30:00Z") as never
      );
      expect(updated).toMatchObject([{ uid: BOOKING_UID, url: `${calendar.externalId}${BOOKING_UID}.ics` }]);
      expect(await busy()).toEqual(
        normalise([
          ...before,
          SERIES_IN_WINDOW,
          { start: "2027-01-28T15:00:00.000Z", end: "2027-01-28T15:30:00.000Z" },
        ])
      );

      await service.deleteEvent(BOOKING_UID);
      expect(await busy()).toEqual(normalise([...before, SERIES_IN_WINDOW]));
      const gone = await fetch(`${calendar.externalId}${BOOKING_UID}.ics`, { headers: { authorization } });
      expect(gone.status).toBe(404);
    } finally {
      await fetch(seriesUrl, { method: "DELETE", headers: { authorization } });
      await fetch(`${calendar.externalId}${BOOKING_UID}.ics`, { method: "DELETE", headers: { authorization } });
    }
  }, 60_000);
});
