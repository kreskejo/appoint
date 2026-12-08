import { deleteCalendarObject, fetchCalendarObjects, updateCalendarObject } from "tsdav";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("tsdav", () => ({
  createAccount: vi.fn(),
  fetchCalendars: vi.fn(),
  fetchCalendarObjects: vi.fn(),
  createCalendarObject: vi.fn().mockResolvedValue({ ok: true }),
  updateCalendarObject: vi.fn().mockResolvedValue({ status: 204 }),
  deleteCalendarObject: vi.fn().mockResolvedValue({ status: 204 }),
  getBasicAuthHeaders: vi.fn().mockReturnValue({ authorization: "Basic dGVzdDp0ZXN0" }),
}));

vi.mock("@calcom/lib/logger", () => ({
  default: {
    getSubLogger: () => ({ debug: vi.fn(), error: vi.fn(), warn: vi.fn() }),
    error: vi.fn(),
  },
}));

vi.mock("@calcom/lib/crypto", () => ({
  symmetricDecrypt: vi.fn().mockImplementation((text) => (typeof text === "object" ? JSON.stringify(text) : text)),
}));

import type { CalendarServiceEvent } from "@calcom/types/Calendar";
import BaseCalendarService from "./CalendarService";

const CALENDAR_URL = "https://caldav.example.com/dav/cal/host/default/";
const OTHER_CALENDAR_URL = "https://caldav.example.com/dav/cal/host/other/";
const UID = "8a7f0d0e-booking";
const OBJECT_URL = `${CALENDAR_URL}${UID}.ics`;

const storedEvent = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "PRODID:-//test//EN",
  "BEGIN:VEVENT",
  `UID:${UID}`,
  "DTSTAMP:20261125T120000Z",
  "DTSTART:20261201T100000Z",
  "DTEND:20261201T103000Z",
  "SUMMARY:Booked meeting",
  "END:VEVENT",
  "END:VCALENDAR",
  "",
].join("\r\n");

class TestCalendarService extends BaseCalendarService {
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
        key: { username: "test", password: "test", url: "https://caldav.example.com" },
      },
      "caldav",
      "https://caldav.example.com"
    );
  }

  async listCalendars() {
    return [CALENDAR_URL, OTHER_CALENDAR_URL].map((externalId) => ({
      externalId,
      name: "Calendar",
      primary: true,
      readOnly: false,
      email: "host@example.com",
      integrationName: "caldav",
      credentialId: 1,
    }));
  }
}

const event: CalendarServiceEvent = {
  type: "caldav",
  uid: UID,
  title: "Booked meeting",
  startTime: "2026-12-02T10:00:00Z",
  endTime: "2026-12-02T10:30:00Z",
  organizer: {
    name: "Host",
    email: "host@example.com",
    timeZone: "UTC",
    language: { translate: ((key: string) => key) as never, locale: "en" },
  },
  attendees: [],
  calendarDescription: "",
};

/** A server that holds the event in one calendar and answers every other address with 404. */
const serverHoldingTheEvent = () =>
  vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) === OBJECT_URL) {
      return new Response(storedEvent, { status: 200, headers: { etag: '"etag-1"' } });
    }
    return new Response("", { status: 404 });
  });

describe("CalDAV events the calendar-multiget does not return", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // What Stalwart answers to the multiget tsdav sends: no object, no error.
    vi.mocked(fetchCalendarObjects).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("deletes the event of a cancelled booking", async () => {
    const fetchMock = serverHoldingTheEvent();
    vi.stubGlobal("fetch", fetchMock);

    await new TestCalendarService().deleteEvent(UID);

    expect(deleteCalendarObject).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deleteCalendarObject).mock.calls[0][0].calendarObject).toEqual({
      url: OBJECT_URL,
      etag: '"etag-1"',
    });
    // The direct read is authenticated like every other request to the server.
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "GET",
      headers: { authorization: "Basic dGVzdDp0ZXN0" },
    });
  });

  it("updates the event of a rescheduled booking", async () => {
    vi.stubGlobal("fetch", serverHoldingTheEvent());

    await new TestCalendarService().updateEvent(UID, event);

    expect(updateCalendarObject).toHaveBeenCalledTimes(1);
    const { calendarObject } = vi.mocked(updateCalendarObject).mock.calls[0][0];
    expect(calendarObject.url).toBe(OBJECT_URL);
    expect(calendarObject.etag).toBe('"etag-1"');
    expect(calendarObject.data).toContain("20261202T100000");
  });

  it("surfaces a rejected CalDAV deletion and accepts an already removed object", async () => {
    vi.stubGlobal("fetch", serverHoldingTheEvent());
    vi.mocked(deleteCalendarObject).mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(new TestCalendarService().deleteEvent(UID)).rejects.toThrow("HTTP 503");
    vi.mocked(deleteCalendarObject).mockResolvedValueOnce(new Response(null, { status: 410 }));
    await expect(new TestCalendarService().deleteEvent(UID)).resolves.toBeUndefined();
  });

  it("deletes the event when the server sends no ETag", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) =>
        String(input) === OBJECT_URL ? new Response(storedEvent, { status: 200 }) : new Response("", { status: 404 })
      )
    );

    await new TestCalendarService().deleteEvent(UID);

    expect(vi.mocked(deleteCalendarObject).mock.calls[0][0].calendarObject).toEqual({ url: OBJECT_URL, etag: "" });
  });

  it("deletes nothing when the event exists in no calendar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));

    await expect(new TestCalendarService().deleteEvent(UID)).resolves.toBeUndefined();

    expect(deleteCalendarObject).not.toHaveBeenCalled();
  });

  it("does not fail the cancellation when a calendar refuses the read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 403 })));

    await expect(new TestCalendarService().deleteEvent(UID)).resolves.toBeUndefined();

    expect(deleteCalendarObject).not.toHaveBeenCalled();
  });

  it("does not delete an object that carries another uid", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(storedEvent.replace(`UID:${UID}`, "UID:someone-elses"), { status: 200 }))
    );

    await new TestCalendarService().deleteEvent(UID);

    expect(deleteCalendarObject).not.toHaveBeenCalled();
  });
});

describe("CalDAV servers that answer the multiget with 404 (tsdav 2.5 throws)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const tsdavNotFound = () => new Error("Collection query failed: 404 Not Found. ");

  it("deletes the event when every multiget throws 404", async () => {
    vi.mocked(fetchCalendarObjects).mockRejectedValue(tsdavNotFound());
    vi.stubGlobal("fetch", serverHoldingTheEvent());

    await new TestCalendarService().deleteEvent(UID);

    expect(deleteCalendarObject).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deleteCalendarObject).mock.calls[0][0].calendarObject).toEqual({
      url: OBJECT_URL,
      etag: '"etag-1"',
    });
  });

  it("deletes the event when only the calendar holding it answers the multiget", async () => {
    vi.mocked(fetchCalendarObjects).mockImplementation(async (params) => {
      if (params?.calendar.url === CALENDAR_URL) return [{ url: OBJECT_URL, etag: '"etag-1"', data: storedEvent }];
      throw tsdavNotFound();
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));

    await new TestCalendarService().deleteEvent(UID);

    expect(deleteCalendarObject).toHaveBeenCalledTimes(1);
  });

  it("updates the event of a rescheduled booking when the multiget throws 404", async () => {
    vi.mocked(fetchCalendarObjects).mockRejectedValue(tsdavNotFound());
    vi.stubGlobal("fetch", serverHoldingTheEvent());

    await new TestCalendarService().updateEvent(UID, event);

    expect(updateCalendarObject).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateCalendarObject).mock.calls[0][0].calendarObject.url).toBe(OBJECT_URL);
  });

  it("falls back to the direct read on other multiget failures", async () => {
    vi.mocked(fetchCalendarObjects).mockRejectedValue(
      new Error("Collection query failed: 500 Internal Server Error. ")
    );
    vi.stubGlobal("fetch", serverHoldingTheEvent());

    await new TestCalendarService().deleteEvent(UID);

    expect(deleteCalendarObject).toHaveBeenCalledTimes(1);
  });
});

describe("CalDAV events the calendar-multiget returns", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not read the calendar that already answered a second time", async () => {
    vi.mocked(fetchCalendarObjects).mockImplementation(async (params) =>
      params?.calendar.url === CALENDAR_URL ? [{ url: OBJECT_URL, etag: '"etag-1"', data: storedEvent }] : []
    );
    const fetchMock = vi.fn(async () => new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await new TestCalendarService().deleteEvent(UID);

    expect(deleteCalendarObject).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([`${OTHER_CALENDAR_URL}${UID}.ics`]);
  });
});
