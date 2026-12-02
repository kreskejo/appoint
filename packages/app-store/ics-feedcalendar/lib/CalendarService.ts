/* eslint-disable @typescript-eslint/triple-slash-reference */
/// <reference path="../../../types/ical.d.ts"/>

import { safeFetch } from "@calcom/lib/ssrfSafeFetch";
import process from "node:process";
import dayjs from "@calcom/dayjs";
import { symmetricDecrypt } from "@calcom/lib/crypto";
import type {
  Calendar,
  CalendarEvent,
  EventBusyDate,
  GetAvailabilityParams,
  IntegrationCalendar,
  NewCalendarEventType,
} from "@calcom/types/Calendar";
import type { CredentialPayload } from "@calcom/types/Credential";
import ICAL from "ical.js";

// for Apple's Travel Time feature only (for now)
const getTravelDurationInSeconds = (vevent: ICAL.Component) => {
  const travelDuration: ICAL.Duration = vevent.getFirstPropertyValue("x-apple-travel-duration");
  if (!travelDuration) return 0;

  // we can't rely on this being a valid duration and it's painful to check, so just try and catch if anything throws
  try {
    const travelSeconds = travelDuration.toSeconds();
    // integer validation as we can never be sure with ical.js
    if (!Number.isInteger(travelSeconds)) return 0;
    return travelSeconds;
  } catch {
    return 0;
  }
};

const applyTravelDuration = (event: ICAL.Event, seconds: number) => {
  if (seconds <= 0) return event;
  // move event start date back by the specified travel time
  event.startDate.second -= seconds;
  return event;
};

const pad = (value: number) => String(value).padStart(2, "0");

// Feeds such as Proton's name a TZID without defining it in a VTIMEZONE. The offset is read at the event's own
// wall-clock time, so one zone is never reused for another TZID or for the other side of a DST change.
const buildFallbackVtimezone = (tzid: string, wallTime: ICAL.Time) => {
  const wallClock = `${wallTime.year}-${pad(wallTime.month)}-${pad(wallTime.day)}T${pad(wallTime.hour)}:${pad(
    wallTime.minute
  )}:${pad(wallTime.second)}`;
  const offset = dayjs.tz(wallClock, tzid).format("Z");

  const timezoneComp = new ICAL.Component("vtimezone");
  timezoneComp.addPropertyWithValue("tzid", tzid);
  const standard = new ICAL.Component("standard");
  standard.addPropertyWithValue("tzoffsetfrom", offset);
  standard.addPropertyWithValue("tzoffsetto", offset);
  standard.addPropertyWithValue("dtstart", "1601-01-01T00:00:00");
  timezoneComp.addSubcomponent(standard);
  return timezoneComp;
};

const CALENDSO_ENCRYPTION_KEY = process.env.CALENDSO_ENCRYPTION_KEY || "";
const ICS_FETCH_TIMEOUT_MS = 10_000;
const ICS_MAX_REDIRECTS = 5;

// Feeds are served by hosts the user names and are expanded on the request thread of every
// availability lookup, so the work one lookup can cause is bounded as a whole, not only per event.
export const ICS_MAX_FEEDS = 20;
export const ICS_MAX_FEED_BYTES = 10 * 1024 * 1024;
export const ICS_MAX_EVENTS_PER_LOOKUP = 20_000;
export const ICS_MAX_OCCURRENCES_PER_LOOKUP = 50_000;
export const ICS_EXPANSION_TIME_BUDGET_MS = 5_000;

export class IcsFeedLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IcsFeedLimitError";
  }
}

/**
 * Feed URLs are supplied by users and fetched by the server on every availability lookup. safeFetch
 * checks the address of every connection it opens (also after a redirect and whatever the name
 * resolves to at that moment), follows a bounded number of redirects and caps the response size.
 */
const fetchFeed = async (feedUrl: string): Promise<string> => {
  const response = await safeFetch(
    feedUrl,
    { signal: AbortSignal.timeout(ICS_FETCH_TIMEOUT_MS) },
    {
      timeoutMs: ICS_FETCH_TIMEOUT_MS,
      maxRedirects: ICS_MAX_REDIRECTS,
      maxResponseBytes: ICS_MAX_FEED_BYTES,
      context: "ics-feed",
    }
  );
  const text = await response.text();
  if (text.length > ICS_MAX_FEED_BYTES) {
    throw new IcsFeedLimitError("ICS feed is too large");
  }
  return text;
};

class ICSFeedCalendarService implements Calendar {
  private urls: string[] = [];
  protected integrationName = "ics-feed_calendar";

  constructor(credential: CredentialPayload) {
    const { urls } = JSON.parse(symmetricDecrypt(credential.key as string, CALENDSO_ENCRYPTION_KEY));
    this.urls = (Array.isArray(urls) ? urls : []).filter((url) => typeof url === "string").slice(0, ICS_MAX_FEEDS);
  }

  createEvent(_event: CalendarEvent, _credentialId: number): Promise<NewCalendarEventType> {
    console.warn("createEvent called on ICS (read-only) feed");
    return Promise.resolve({
      uid: _event.uid || "",
      type: this.integrationName,
      id: "",
      password: "",
      url: "",
      additionalInfo: { calWarnings: ["ICS feed is read-only"] },
    });
  }

  deleteEvent(_uid: string, _event: CalendarEvent, _externalCalendarId?: string): Promise<unknown> {
    console.warn("deleteEvent called on ICS (read-only) feed");
    return Promise.resolve();
  }

  updateEvent(
    _uid: string,
    _event: CalendarEvent,
    _externalCalendarId?: string
  ): Promise<NewCalendarEventType | NewCalendarEventType[]> {
    console.warn("updateEvent called on ICS (read-only) feed");
    return Promise.resolve({
      uid: _event.uid || "",
      type: this.integrationName,
      id: "",
      password: "",
      url: "",
      additionalInfo: { calWarnings: ["ICS feed is read-only"] },
    });
  }

  fetchCalendars = async (): Promise<{ url: string; vcalendar: ICAL.Component }[]> => {
    const reqPromises = await Promise.allSettled(
      this.urls.map(async (url) => {
        return [url, await fetchFeed(url)] as const;
      })
    );
    const res = reqPromises
      .filter((x): x is PromiseFulfilledResult<readonly [string, string]> => x.status === "fulfilled")
      .map((x) => x.value);
    return res
      .map((x) => {
        try {
          const jcalData = ICAL.parse(x[1]);
          return {
            url: x[0],
            vcalendar: new ICAL.Component(jcalData),
          };
        } catch (e) {
          console.error("Error parsing calendar object: ", e);
          return null;
        }
      })
      .filter((x) => x !== null) as { url: string; vcalendar: ICAL.Component }[];
  };

  /**
   * getUserTimezoneFromDB() retrieves the timezone of a user from the database.
   *
   * @param {number} id - The user's unique identifier.
   * @returns {Promise<string | undefined>} - A Promise that resolves to the user's timezone or "Europe/London" as a default value if the timezone is not found.
   */
  getUserTimezoneFromDB = async (id: number): Promise<string | undefined> => {
    const prisma = await import("@calcom/prisma").then((mod) => mod.default);
    const user = await prisma.user.findUnique({
      where: {
        id,
      },
      select: {
        timeZone: true,
      },
    });
    return user?.timeZone;
  };

  /**
   * getUserId() extracts the user ID from the first calendar in an array of IntegrationCalendars.
   *
   * @param {IntegrationCalendar[]} selectedCalendars - An array of IntegrationCalendars.
   * @returns {number | null} - The user ID associated with the first calendar in the array, or null if the array is empty or the user ID is not found.
   */
  getUserId = (selectedCalendars: IntegrationCalendar[]): number | null => {
    if (selectedCalendars.length === 0) {
      return null;
    }
    return selectedCalendars[0].userId || null;
  };

  async getAvailability(params: GetAvailabilityParams): Promise<EventBusyDate[]> {
    const { dateFrom, dateTo, selectedCalendars } = params;
    const startISOString = new Date(dateFrom).toISOString();

    const calendars = await this.fetchCalendars();

    const userId = this.getUserId(selectedCalendars);
    // we use the userId from selectedCalendars to fetch the user's timeZone from the database primarily for all-day events without any timezone information
    const userTimeZone = userId ? await this.getUserTimezoneFromDB(userId) : "Europe/London";
    const events: { start: string; end: string; title: string }[] = [];

    // One budget for the whole lookup, shared by all feeds and all events
    const expansionStartedAt = Date.now();
    let eventBudget = ICS_MAX_EVENTS_PER_LOOKUP;
    let occurrenceBudget = ICS_MAX_OCCURRENCES_PER_LOOKUP;
    const assertWithinTimeBudget = () => {
      if (Date.now() - expansionStartedAt > ICS_EXPANSION_TIME_BUDGET_MS) {
        throw new IcsFeedLimitError("ICS feeds take too long to expand");
      }
    };

    calendars.forEach(({ vcalendar }) => {
      const vevents = vcalendar.getAllSubcomponents("vevent");
      vevents.forEach((vevent) => {
        eventBudget -= 1;
        if (eventBudget < 0) {
          throw new IcsFeedLimitError(`ICS feeds hold more than ${ICS_MAX_EVENTS_PER_LOOKUP} events`);
        }
        assertWithinTimeBudget();

        // if event status is free or transparent, DON'T return (unlike usual getAvailability)
        //
        // commented out because a lot of public ICS feeds that describe stuff like
        // public holidays have them marked as transparent. if that is explicitly
        // added to cal.com as an ICS feed, it should probably not be ignored.
        // if (vevent?.getFirstPropertyValue("transp") === "TRANSPARENT") return;

        const event = new ICAL.Event(vevent);
        const title = String(vevent.getFirstPropertyValue("summary"));
        const dtstartProperty = vevent.getFirstProperty("dtstart");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const tzidFromDtstart = dtstartProperty ? (dtstartProperty as any).jCal[1].tzid : undefined;

        const dtstart: { [key: string]: string } | undefined = vevent?.getFirstPropertyValue("dtstart");
        const timezone = dtstart ? dtstart["timezone"] : undefined;
        // We check if the dtstart timezone is in UTC which is actually represented by Z instead, but not recognized as that in ICAL.js as UTC
        const isUTC = timezone === "Z";

        // Fix precedence: prioritize TZID from DTSTART property, then standalone TZID, then UTC, then fallback
        const tzid: string | undefined =
          tzidFromDtstart || vevent?.getFirstPropertyValue("tzid") || (isUTC ? "UTC" : timezone);
        const definedVtimezone = tzid
          ? vcalendar
              .getAllSubcomponents("vtimezone")
              .find((vtimezoneComp) => vtimezoneComp.getFirstPropertyValue("tzid") === tzid)
          : undefined;
        const feedHasVtimezone = !!vcalendar.getFirstSubcomponent("vtimezone");
        let fallbackTzid: string | undefined = definedVtimezone
          ? undefined
          : tzid || (feedHasVtimezone ? undefined : userTimeZone);

        if (fallbackTzid) {
          // Checked once per event so a zone name that is not an IANA zone is logged once, not once per occurrence.
          try {
            buildFallbackVtimezone(fallbackTzid, event.startDate);
          } catch (e) {
            // Adds try-catch to ensure the code proceeds when Apple Calendar provides non-standard TZIDs
            console.log("error in adding vtimezone", e);
            fallbackTzid = undefined;
          }
        } else if (!definedVtimezone && !feedHasVtimezone) {
          console.error("No timezone found");
        }

        const getVtimezone = (wallTime: ICAL.Time) => {
          if (definedVtimezone) return definedVtimezone;
          if (fallbackTzid) return buildFallbackVtimezone(fallbackTzid, wallTime);
          return vcalendar.getFirstSubcomponent("vtimezone");
        };

        // mutate event to consider travel time
        applyTravelDuration(event, getTravelDurationInSeconds(vevent));

        if (event.isRecurring()) {
          let maxIterations = 365;
          if (["HOURLY", "SECONDLY", "MINUTELY"].includes(event.getRecurrenceTypes())) {
            console.error(`Won't handle [${event.getRecurrenceTypes()}] recurrence`);
            return;
          }

          const start = dayjs(dateFrom);
          const end = dayjs(dateTo);
          const startDate = ICAL.Time.fromDateTimeString(startISOString);
          // ical.js 2 reads the trailing Z as UTC. The clock values below are the event's own wall-clock time,
          // so the iteration start has to live in the event's zone, otherwise every occurrence is taken as UTC.
          startDate.zone = event.startDate.zone;
          startDate.hour = event.startDate.hour;
          startDate.minute = event.startDate.minute;
          startDate.second = event.startDate.second;
          const iterator = event.iterator(startDate);
          let current: ICAL.Time;
          let currentEvent;
          let currentStart = null;
          let currentError;

          while (
            maxIterations > 0 &&
            (currentStart === null || currentStart.isAfter(end) === false) &&
            // this iterator was poorly implemented, normally done is expected to be
            // returned
            (current = iterator.next())
          ) {
            maxIterations -= 1;
            occurrenceBudget -= 1;
            if (occurrenceBudget < 0) {
              throw new IcsFeedLimitError(
                `ICS feeds expand to more than ${ICS_MAX_OCCURRENCES_PER_LOOKUP} occurrences`
              );
            }
            assertWithinTimeBudget();

            try {
              // @see https://github.com/mozilla-comm/ical.js/issues/514
              currentEvent = event.getOccurrenceDetails(current);
            } catch (error) {
              if (error instanceof Error && error.message !== currentError) {
                currentError = error.message;
              }
            }
            if (!currentEvent) return;
            // do not mix up caldav and icalendar! For the recurring events here, the timezone
            // provided is relevant, not as pointed out in https://datatracker.ietf.org/doc/html/rfc4791#section-9.6.5
            // where recurring events are always in utc (in caldav!). Thus, apply the time zone here.
            const occurrenceVtimezone = getVtimezone(currentEvent.startDate);
            if (occurrenceVtimezone) {
              const zone = new ICAL.Timezone(occurrenceVtimezone);
              currentEvent.startDate = currentEvent.startDate.convertToZone(zone);
              currentEvent.endDate = currentEvent.endDate.convertToZone(zone);
            }
            currentStart = dayjs(currentEvent.startDate.toJSDate());

            if (currentStart.isBetween(start, end) === true) {
              events.push({
                start: currentStart.toISOString(),
                end: dayjs(currentEvent.endDate.toJSDate()).toISOString(),
                title,
              });
            }
          }
          if (maxIterations <= 0) {
            console.warn("could not find any occurrence for recurring event in 365 iterations");
          }
          return;
        }

        const vtimezone = getVtimezone(event.startDate);
        if (vtimezone) {
          const zone = new ICAL.Timezone(vtimezone);
          event.startDate = event.startDate.convertToZone(zone);
          event.endDate = event.endDate.convertToZone(zone);
        }

        const finalStartISO = dayjs(event.startDate.toJSDate()).toISOString();
        const finalEndISO = dayjs(event.endDate.toJSDate()).toISOString();
        return events.push({
          start: finalStartISO,
          end: finalEndISO,
          title,
        });
      });
    });

    return Promise.resolve(events);
  }

  async listCalendars(): Promise<IntegrationCalendar[]> {
    const vcals = await this.fetchCalendars();

    return vcals.map(({ url, vcalendar }) => {
      const name: string = vcalendar.getFirstPropertyValue("x-wr-calname");
      return {
        name,
        readOnly: true,
        externalId: url,
        integration: this.integrationName,
      };
    });
  }
}

/**
 * Factory function that creates an ICS Feed Calendar service instance.
 * This is exported instead of the class to prevent internal types
 * from leaking into the emitted .d.ts file.
 */
export default function BuildCalendarService(credential: CredentialPayload): Calendar {
  return new ICSFeedCalendarService(credential);
}
