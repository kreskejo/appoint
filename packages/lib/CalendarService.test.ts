import ICAL from "ical.js";
import { createEvent as createIcsEvent } from "ics";
import {
  createAccount,
  createCalendarObject,
  fetchCalendarObjects,
  fetchCalendars,
  updateCalendarObject,
} from "tsdav";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("ics", () => ({
  createEvent: vi.fn(),
}));

vi.mock("tsdav", () => ({
  createAccount: vi.fn(),
  fetchCalendars: vi.fn(),
  fetchCalendarObjects: vi.fn(),
  createCalendarObject: vi.fn().mockResolvedValue({ ok: true }),
  updateCalendarObject: vi.fn().mockResolvedValue({ status: 200 }),
  deleteCalendarObject: vi.fn(),
  getBasicAuthHeaders: vi.fn().mockReturnValue({}),
}));

vi.mock("@calcom/lib/logger", () => ({
  default: {
    getSubLogger: () => ({
      debug: vi.fn(),
      error: vi.fn(),
      warn: vi.fn(),
    }),
  },
}));

vi.mock("@calcom/lib/crypto", () => ({
  symmetricDecrypt: vi.fn().mockImplementation((text) => {
    if (typeof text === "object") {
      return JSON.stringify(text);
    }
    return text;
  }),
}));

vi.mock("./CalEventParser", () => ({
  getLocation: vi.fn().mockReturnValue("Test Location"),
  getRichDescription: vi.fn().mockReturnValue("Test Description"),
}));

import type { CalendarServiceEvent } from "@calcom/types/Calendar";
import BaseCalendarService, { CALDAV_MAX_ITERATIONS_PER_LOOKUP } from "./CalendarService";

const createMockEvent = (overrides: Partial<CalendarServiceEvent> = {}): CalendarServiceEvent => ({
  type: "caldav",
  title: "Test Event",
  startTime: "2023-01-01T10:00:00Z",
  endTime: "2023-01-01T11:00:00Z",
  organizer: {
    name: "Test",
    email: "test@example.com",
    timeZone: "UTC",
    language: { translate: ((key: string) => key) as never, locale: "en" },
  },
  attendees: [],
  calendarDescription: "Test Description",
  ...overrides,
});

class TestCalendarService extends BaseCalendarService {
  constructor() {
    super(
      {
        id: 1,
        type: "caldav_calendar",
        delegationCredentialId: null,
        user: { email: "test@example.com" },
        userId: 1,
        teamId: null,
        appId: "caldav",
        invalid: false,
        key: {
          username: "test",
          password: "test",
          url: "https://caldav.example.com",
        },
      },
      "caldav",
      "https://caldav.example.com"
    );
  }

  async listCalendars() {
    return [
      {
        externalId: "https://caldav.example.com/calendar/",
        name: "Test Calendar",
        primary: true,
        readOnly: false,
        email: "test@example.com",
        integrationName: "caldav",
        credentialId: 1,
      },
    ];
  }

  async testUpdateEvent(uid: string, event: CalendarServiceEvent, externalCalendarId: string) {
    return this.updateEvent(uid, event);
  }
}

describe("CalendarService - actual timezone payload round trips", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const realIcs = await vi.importActual<typeof import("ics")>("ics");
    vi.mocked(createIcsEvent).mockImplementation(realIcs.createEvent);
  });

  function expectRoundTrip(payload: string, timezone: string, start: string, end: string) {
    const calendar = new ICAL.Component(ICAL.parse(payload));
    const zoneComponent = calendar.getFirstSubcomponent("vtimezone");
    const eventComponent = calendar.getFirstSubcomponent("vevent");
    if (!zoneComponent || !eventComponent) throw new Error("Expected a timezone and event");
    expect(zoneComponent.getFirstPropertyValue("tzid")).toBe(timezone);
    expect(payload).toContain(`DTSTART;TZID=${timezone}:`);
    const zone = new ICAL.Timezone(zoneComponent);
    const parsed = new ICAL.Event(eventComponent);
    // Bind the timezone carried by the payload instead of relying on a global registry.
    parsed.startDate.zone = zone;
    parsed.endDate.zone = zone;
    expect(parsed.startDate.toJSDate().toISOString()).toBe(new Date(start).toISOString());
    expect(parsed.endDate.toJSDate().toISOString()).toBe(new Date(end).toISOString());
  }

  it.each([
    { timezone: "Europe/Paris", start: "2026-01-15T12:30:00Z", local: "20260115T133000" },
    { timezone: "Europe/Paris", start: "2026-07-15T11:30:00Z", local: "20260715T133000" },
    { timezone: "Europe/Paris", start: "2026-03-29T00:00:00Z", local: "20260329T010000" },
    { timezone: "Europe/Paris", start: "2026-03-29T02:00:00Z", local: "20260329T040000" },
    { timezone: "Australia/Sydney", start: "2026-01-15T02:30:00Z", local: "20260115T133000" },
    { timezone: "Australia/Sydney", start: "2026-07-15T03:30:00Z", local: "20260715T133000" },
    { timezone: "UTC", start: "2026-01-15T13:30:00Z", local: "20260115T133000" },
    { timezone: "Asia/Kathmandu", start: "2026-01-15T07:45:00Z", local: "20260115T133000" },
  ])("round-trips $timezone at $start", async ({ timezone, start, local }) => {
    const end = new Date(new Date(start).getTime() + 30 * 60_000).toISOString();
    const service = new TestCalendarService();
    const event = createMockEvent({
      uid: "timezone-round-trip",
      startTime: start,
      endTime: end,
      organizer: { ...createMockEvent().organizer, timeZone: timezone },
    });
    await service.createEvent(event, 1);
    const payload = vi.mocked(createCalendarObject).mock.calls[0][0].iCalString;
    expect(payload).toContain("BEGIN:VTIMEZONE");
    expect(payload).toContain(`DTSTART;TZID=${timezone}:${local}`);
    expectRoundTrip(payload, timezone, start, end);
  });

  it("round-trips a reschedule into Paris winter through the CalDAV update client", async () => {
    const service = new TestCalendarService();
    const event = createMockEvent({
      uid: "winter-reschedule",
      startTime: "2026-01-15T12:30:00Z",
      endTime: "2026-01-15T13:00:00Z",
      organizer: { ...createMockEvent().organizer, timeZone: "Europe/Paris" },
    });
    await service.createEvent(
      { ...event, startTime: "2026-07-15T11:30:00Z", endTime: "2026-07-15T12:00:00Z" },
      1
    );
    vi.mocked(fetchCalendarObjects).mockResolvedValue([
      {
        url: "https://caldav.example.com/calendar/winter-reschedule.ics",
        etag: '"existing-etag"',
        data: vi.mocked(createCalendarObject).mock.calls[0][0].iCalString,
      },
    ]);
    await service.updateEvent("winter-reschedule", event);
    const payload = vi.mocked(updateCalendarObject).mock.calls[0][0].calendarObject.data;
    if (typeof payload !== "string") throw new Error("Expected an iCalendar update payload");
    expectRoundTrip(payload, "Europe/Paris", event.startTime, event.endTime);
  });
});

describe("CalendarService - UID Consistency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should use event.uid when provided, not generate a new UUID", async () => {
    const service = new TestCalendarService();
    const bookingUid = "booking-uid-from-database-abc123";
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${bookingUid}\r\nDTSTART:20230615T150000Z\r\nDTEND:20230615T160000Z\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({ uid: bookingUid });
    const result = await service.createEvent(event, 1);

    expect(result.uid).toBe(bookingUid);
    expect(result.id).toBe(bookingUid);

    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
    expect(calledArg.filename).toBe(`${bookingUid}.ics`);

    const icsCallArg = vi.mocked(createIcsEvent).mock.calls[0][0];
    expect(icsCallArg.uid).toBe(bookingUid);
  });

  it("should generate a new UUID when event.uid is not provided", async () => {
    const service = new TestCalendarService();
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:generated-uuid\r\nDTSTART:20230615T150000Z\r\nDTEND:20230615T160000Z\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({ uid: undefined });
    const result = await service.createEvent(event, 1);

    expect(result.uid).toBeTruthy();
    expect(typeof result.uid).toBe("string");
    expect(result.uid.length).toBeGreaterThan(0);
  });

  it("should use the same uid for CalDAV filename and ics UID property", async () => {
    const service = new TestCalendarService();
    const bookingUid = "consistent-uid-xyz789";
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:${bookingUid}\r\nDTSTART:20230615T150000Z\r\nDTEND:20230615T160000Z\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({ uid: bookingUid });
    await service.createEvent(event, 1);

    const icsCallArg = vi.mocked(createIcsEvent).mock.calls[0][0];
    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];

    expect(icsCallArg.uid).toBe(bookingUid);
    expect(calledArg.filename).toBe(`${bookingUid}.ics`);
    expect(icsCallArg.uid).toBe(calledArg.filename?.replace(".ics", ""));
  });
});

describe("CalendarService - VTIMEZONE Generation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should include VTIMEZONE block in created CalDAV event", async () => {
    const service = new TestCalendarService();
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-uid\r\nDTSTART:20230615T150000Z\r\nDURATION:PT1H\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({
      startTime: "2023-06-15T15:00:00Z",
      endTime: "2023-06-15T16:00:00Z",
      organizer: {
        name: "Test",
        email: "test@example.com",
        timeZone: "America/Chicago",
        language: { translate: ((key: string) => key) as never, locale: "en" },
      },
    });

    await service.createEvent(event, 1);

    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
    const iCalString = calledArg.iCalString;

    expect(iCalString).toContain("BEGIN:VTIMEZONE");
    expect(iCalString).toContain("END:VTIMEZONE");
    expect(iCalString).toContain("TZID:America/Chicago");
  });

  it("should use TZID in DTSTART instead of UTC Z suffix", async () => {
    const service = new TestCalendarService();
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-uid\r\nDTSTART:20230615T150000Z\r\nDURATION:PT1H\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({
      startTime: "2023-06-15T15:00:00Z",
      endTime: "2023-06-15T16:00:00Z",
      organizer: {
        name: "Test",
        email: "test@example.com",
        timeZone: "America/Chicago",
        language: { translate: ((key: string) => key) as never, locale: "en" },
      },
    });

    await service.createEvent(event, 1);

    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
    const iCalString = calledArg.iCalString;

    expect(iCalString).toContain("DTSTART;TZID=America/Chicago:");
    const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");
    expect(unfolded).not.toMatch(/^DTSTART:[0-9]{8}T[0-9]{6}Z/m);
  });

  it("should convert UTC time to local time correctly for America/Chicago", async () => {
    const service = new TestCalendarService();
    // 2023-01-15T15:00:00Z = 2023-01-15T09:00:00 in America/Chicago (UTC-6 in January)
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-uid\r\nDTSTART:20230115T150000Z\r\nDURATION:PT1H\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({
      startTime: "2023-01-15T15:00:00Z",
      endTime: "2023-01-15T16:00:00Z",
      organizer: {
        name: "Test",
        email: "test@example.com",
        timeZone: "America/Chicago",
        language: { translate: ((key: string) => key) as never, locale: "en" },
      },
    });

    await service.createEvent(event, 1);

    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
    const iCalString = calledArg.iCalString;
    const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");

    expect(unfolded).toContain("DTSTART;TZID=America/Chicago:20230115T090000");
  });

  it("should place VTIMEZONE block before BEGIN:VEVENT", async () => {
    const service = new TestCalendarService();
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-uid\r\nDTSTART:20230615T150000Z\r\nDURATION:PT1H\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({
      startTime: "2023-06-15T15:00:00Z",
      endTime: "2023-06-15T16:00:00Z",
      organizer: {
        name: "Test",
        email: "test@example.com",
        timeZone: "America/Chicago",
        language: { translate: ((key: string) => key) as never, locale: "en" },
      },
    });
    await service.createEvent(event, 1);

    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
    const iCalString = calledArg.iCalString;

    const vtimezoneIdx = iCalString.indexOf("BEGIN:VTIMEZONE");
    const veventIdx = iCalString.indexOf("BEGIN:VEVENT");

    expect(vtimezoneIdx).toBeGreaterThan(-1);
    expect(veventIdx).toBeGreaterThan(-1);
    expect(vtimezoneIdx).toBeLessThan(veventIdx);
  });

  it("should produce valid 8-digit DTSTART dates in VTIMEZONE blocks", async () => {
    const service = new TestCalendarService();
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-uid\r\nDTSTART:20230615T120000Z\r\nDURATION:PT1H\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({
      startTime: "2023-06-15T12:00:00Z",
      endTime: "2023-06-15T13:00:00Z",
      organizer: {
        name: "Test",
        email: "test@example.com",
        timeZone: "America/New_York",
        language: { translate: ((key: string) => key) as never, locale: "en" },
      },
    });

    await service.createEvent(event, 1);

    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
    const iCalString = calledArg.iCalString;

    const vtimezoneBlock = iCalString.slice(
      iCalString.indexOf("BEGIN:VTIMEZONE"),
      iCalString.indexOf("END:VTIMEZONE") + 13
    );
    const dtStartMatches = vtimezoneBlock.match(/DTSTART:(\d+)T/g);
    expect(dtStartMatches).not.toBeNull();
    for (const match of dtStartMatches ?? []) {
      const dateStr = match.replace("DTSTART:", "").replace("T", "");
      expect(dateStr).toHaveLength(8); // YYYYMMDD = 8 chars
    }
  });

  it("should use pre-transition local time for VTIMEZONE DTSTART (RFC 5545)", async () => {
    const service = new TestCalendarService();
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-uid\r\nDTSTART:20230615T120000Z\r\nDURATION:PT1H\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({
      startTime: "2023-06-15T12:00:00Z",
      endTime: "2023-06-15T13:00:00Z",
      organizer: {
        name: "Test",
        email: "test@example.com",
        timeZone: "America/New_York",
        language: { translate: ((key: string) => key) as never, locale: "en" },
      },
    });

    await service.createEvent(event, 1);

    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
    const iCalString = calledArg.iCalString;

    const vtimezoneBlock = iCalString.slice(
      iCalString.indexOf("BEGIN:VTIMEZONE"),
      iCalString.indexOf("END:VTIMEZONE") + 13
    );

    // America/New_York 2023: spring forward March 12 at 2:00 AM EST,
    // fall back November 5 at 2:00 AM EDT.
    // RFC 5545 requires DTSTART to use pre-transition local time (02:00),
    // not the post-transition time (03:00 for spring forward, 01:00 for fall back).
    const daylightBlock = vtimezoneBlock.slice(
      vtimezoneBlock.indexOf("BEGIN:DAYLIGHT"),
      vtimezoneBlock.indexOf("END:DAYLIGHT")
    );
    expect(daylightBlock).toContain("DTSTART:20230312T020000");

    const standardBlock = vtimezoneBlock.slice(
      vtimezoneBlock.indexOf("BEGIN:STANDARD"),
      vtimezoneBlock.indexOf("END:STANDARD")
    );
    expect(standardBlock).toContain("DTSTART:20231105T020000");
  });

  it("should use correct DST rules for Southern Hemisphere (Australia/Sydney)", async () => {
    const service = new TestCalendarService();
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-uid\r\nDTSTART:20230115T020000Z\r\nDURATION:PT1H\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    const event = createMockEvent({
      startTime: "2023-01-15T02:00:00Z",
      endTime: "2023-01-15T03:00:00Z",
      organizer: {
        name: "Test",
        email: "test@example.com",
        timeZone: "Australia/Sydney",
        language: { translate: ((key: string) => key) as never, locale: "en" },
      },
    });

    await service.createEvent(event, 1);

    const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
    const iCalString = calledArg.iCalString;

    expect(iCalString).toContain("BEGIN:VTIMEZONE");
    expect(iCalString).toContain("TZID:Australia/Sydney");
    const vtimezoneBlock = iCalString.slice(
      iCalString.indexOf("BEGIN:VTIMEZONE"),
      iCalString.indexOf("END:VTIMEZONE") + 13
    );
    expect(vtimezoneBlock).toContain("BEGIN:DAYLIGHT");
    expect(vtimezoneBlock).toContain("BEGIN:STANDARD");
  });

  it("should apply timezone fix to updateEvent as well", async () => {
    const service = new TestCalendarService();
    const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:test-uid\r\nDTSTART:20230615T150000Z\r\nATTENDEE;CN=Guest:mailto:guest@example.com\r\nDURATION:PT1H\r\nEND:VEVENT\r\nEND:VCALENDAR`;

    vi.mocked(createIcsEvent).mockReturnValue({
      error: null as unknown as Error,
      value: mockIcsOutput,
    });

    (service as unknown as Record<string, unknown>).getEventsByUID = vi.fn().mockResolvedValue([
      {
        uid: "test-uid",
        url: "https://caldav.example.com/calendar/test.ics",
        etag: '"etag123"',
      },
    ]);

    const event = createMockEvent({
      uid: "test-uid",
      startTime: "2023-06-15T15:00:00Z",
      endTime: "2023-06-15T16:00:00Z",
      organizer: {
        name: "Test",
        email: "test@example.com",
        timeZone: "America/Chicago",
        language: { translate: ((key: string) => key) as never, locale: "en" },
      },
    });

    await service.testUpdateEvent("test-uid", event, "https://caldav.example.com/calendar/");

    const calledArg = vi.mocked(updateCalendarObject).mock.calls[0][0];
    const data = calledArg.calendarObject.data;

    expect(data).toContain("BEGIN:VTIMEZONE");
    expect(data).toContain("TZID:America/Chicago");
    expect(data).toContain("DTSTART;TZID=America/Chicago:");
  });
});

describe("CalendarService - SCHEDULE-AGENT injection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("injectScheduleAgent", () => {
    it("should inject SCHEDULE-AGENT=CLIENT into ATTENDEE lines", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nMETHOD:PUBLISH\r\nATTENDEE;CN=Guest:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");

      expect(unfolded).toContain("ATTENDEE;CN=Guest;SCHEDULE-AGENT=CLIENT:mailto:guest@example.com");
      expect(unfolded).not.toContain("METHOD:PUBLISH");
    });

    it("should inject SCHEDULE-AGENT=CLIENT into ORGANIZER lines", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nORGANIZER;CN=Test:mailto:test@example.com\r\nATTENDEE;CN=Guest:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");

      expect(unfolded).toContain("ORGANIZER;CN=Test;SCHEDULE-AGENT=CLIENT:mailto:test@example.com");
      expect(unfolded).toContain("ATTENDEE;CN=Guest;SCHEDULE-AGENT=CLIENT:mailto:guest@example.com");
    });

    it("should not duplicate SCHEDULE-AGENT if already present", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nATTENDEE;SCHEDULE-AGENT=SERVER;CN=Guest:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;

      const scheduleAgentCount = (iCalString.match(/SCHEDULE-AGENT/g) || []).length;
      expect(scheduleAgentCount).toBe(1);
    });

    it("should handle quoted colons in CN parameter", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nATTENDEE;CN="John: CEO":mailto:john@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");

      expect(unfolded).toContain('ATTENDEE;CN="John: CEO";SCHEDULE-AGENT=CLIENT:mailto:john@example.com');
    });

    it("should remove METHOD:PUBLISH per RFC 4791", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nMETHOD:PUBLISH\r\nATTENDEE;CN=Guest:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;

      expect(iCalString).not.toContain("METHOD:PUBLISH");
    });

    it("should handle case-insensitive ATTENDEE matching", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nattendee;cn=Guest:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");

      expect(unfolded).toContain("SCHEDULE-AGENT=CLIENT");
    });
  });

  describe("RFC 5545 Line Folding", () => {
    it("should fold long lines at 75 octets", async () => {
      const service = new TestCalendarService();
      const longName = "A".repeat(60);
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nATTENDEE;CN=${longName}:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const lines = iCalString.split("\r\n");

      lines.forEach((line) => {
        const byteLength = new TextEncoder().encode(line).length;
        expect(byteLength).toBeLessThanOrEqual(75);
      });
    });

    it("should handle UTF-8 multi-byte characters correctly", async () => {
      const service = new TestCalendarService();
      const unicodeName = "\u4E2D".repeat(30);
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nORGANIZER;CN=${unicodeName}:mailto:test@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const lines = iCalString.split("\r\n");

      lines.forEach((line) => {
        const byteLength = new TextEncoder().encode(line).length;
        expect(byteLength).toBeLessThanOrEqual(75);
      });

      const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");
      expect(unfolded).toContain("SCHEDULE-AGENT=CLIENT");
    });

    it("should handle folded input lines correctly", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nATTENDEE;CN=Very Long Name That Will Be\r\n  Folded:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");

      expect(unfolded).toContain("SCHEDULE-AGENT=CLIENT");
    });
  });

  describe("updateEvent", () => {
    it("should inject SCHEDULE-AGENT=CLIENT on update", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nATTENDEE;CN=Guest:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      (service as unknown as Record<string, unknown>).getEventsByUID = vi.fn().mockResolvedValue([
        {
          uid: "test-uid",
          url: "https://caldav.example.com/calendar/test.ics",
          etag: '"etag123"',
        },
      ]);

      const event = createMockEvent({ uid: "test-uid" });

      await service.testUpdateEvent("test-uid", event, "https://caldav.example.com/calendar/");

      const calledArg = vi.mocked(updateCalendarObject).mock.calls[0][0];
      const data = calledArg.calendarObject.data;
      const unfolded = data.replace(/\r?\n[ \t]/g, "");

      expect(unfolded).toContain("SCHEDULE-AGENT=CLIENT");
    });
  });

  describe("Edge cases", () => {
    it("should handle ATTENDEE with multiple parameters", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nATTENDEE;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN=Guest:mailto:guest@example.com\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");

      expect(unfolded).toContain("PARTSTAT=NEEDS-ACTION");
      expect(unfolded).toContain("RSVP=TRUE");
      expect(unfolded).toContain("SCHEDULE-AGENT=CLIENT");
    });

    it("should handle ATTENDEE with http URI", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nATTENDEE;CN=Guest:http://example.com/user\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;
      const unfolded = iCalString.replace(/\r?\n[ \t]/g, "");

      expect(unfolded).toContain("ATTENDEE;CN=Guest;SCHEDULE-AGENT=CLIENT:http://example.com/user");
    });

    it("should preserve other iCal properties unchanged", async () => {
      const service = new TestCalendarService();
      const mockIcsOutput = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Appoint//NONSGML//EN\r\nBEGIN:VEVENT\r\nATTENDEE;CN=Guest:mailto:guest@example.com\r\nDTSTART:20230101T100000Z\r\nDTEND:20230101T110000Z\r\nEND:VEVENT\r\nEND:VCALENDAR`;
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: mockIcsOutput,
      });

      const event = createMockEvent();

      await service.createEvent(event, 1);

      const calledArg = vi.mocked(createCalendarObject).mock.calls[0][0];
      const iCalString = calledArg.iCalString;

      expect(iCalString).toContain("VERSION:2.0");
      expect(iCalString).toContain("PRODID:-//Appoint//NONSGML//EN");
    });

    it("should handle empty iCalString gracefully", async () => {
      const service = new TestCalendarService();
      vi.mocked(createIcsEvent).mockReturnValue({
        error: null as unknown as Error,
        value: "",
      });

      const event = createMockEvent();

      await expect(service.createEvent(event, 1)).rejects.toThrow();
    });
  });

  describe("CalendarService - Recurring CalDAV Event Expansion (#30195)", () => {
    const dailySince = (dtstart: string) => `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Cal.diy//NONSGML//EN
BEGIN:VEVENT
UID:daily-${dtstart}@example.com
DTSTART:${dtstart}T130000Z
DTEND:${dtstart}T140000Z
RRULE:FREQ=DAILY
SUMMARY:Daily
TRANSP:OPAQUE
END:VEVENT
END:VCALENDAR`;

    const queryOneDay = (service: TestCalendarService, ics: string) => {
      vi.mocked(fetchCalendarObjects).mockResolvedValueOnce([
        { data: ics, url: "https://caldav.example.com/events/daily.ics", etag: "1" } as any,
      ]);
      return service.getAvailability({
        dateFrom: "2026-10-06T00:00:00.000Z",
        dateTo: "2026-10-06T23:59:59.000Z",
        selectedCalendars: [
          { externalId: "https://caldav.example.com/calendar/", integration: "caldav", credentialId: 1 },
        ],
      });
    };

    it("still finds today's occurrence of a daily series that started decades ago", async () => {
      const availability = await queryOneDay(new TestCalendarService(), dailySince("20000101"));
      expect(availability).toHaveLength(1);
    });

    it("stops expanding a series whose start lies absurdly far before the query window", async () => {
      const iterate = vi.spyOn(ICAL.RecurExpansion.prototype, "next");
      try {
        await expect(queryOneDay(new TestCalendarService(), dailySince("18000101"))).resolves.toEqual([]);
        expect(iterate.mock.calls.length).toBeLessThanOrEqual(50_000);
      } finally {
        iterate.mockRestore();
      }
    }, 120_000);

    it("does not build occurrence details for occurrences far before the window", async () => {
      const occurrenceDetails = vi.spyOn(ICAL.Event.prototype, "getOccurrenceDetails");
      try {
        await expect(queryOneDay(new TestCalendarService(), dailySince("20000101"))).resolves.toHaveLength(1);
        expect(occurrenceDetails.mock.calls.length).toBeLessThan(10);
      } finally {
        occurrenceDetails.mockRestore();
      }
    });

    it("skips a series ical.js cannot expand instead of failing the whole lookup", async () => {
      // The clock stands still, so that only the limit on steps ends the series. On a busy machine the
      // five seconds the lookup may take ran out first and the lookup failed as a whole.
      const now = Date.now();
      const nowSpy = vi.spyOn(Date, "now").mockReturnValue(now);
      try {
        await expect(queryOneDay(new TestCalendarService(), dailySince("10000101"))).resolves.toEqual([]);
      } finally {
        nowSpy.mockRestore();
      }
    });

    it("should correctly anchor weekly recurrence without BYDAY to event DTSTART", async () => {
      const service = new TestCalendarService();

      // Tuesday 2026-08-18 13:00 to 14:00 UTC
      const mockRecurringIcs = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Cal.diy//NONSGML//EN
BEGIN:VEVENT
UID:recurring-tuesdays@example.com
DTSTART:20260818T130000Z
DTEND:20260818T140000Z
RRULE:FREQ=WEEKLY
SUMMARY:Weekly Sync on Tuesdays
TRANSP:OPAQUE
END:VEVENT
END:VCALENDAR`;

      vi.mocked(fetchCalendarObjects).mockResolvedValueOnce([
        {
          data: mockRecurringIcs,
          url: "https://caldav.example.com/events/recurring.ics",
          etag: "12345",
        } as any,
      ]);

      // Query on Monday 2026-10-05: should NOT find any occurrence
      const mondayAvailability = await service.getAvailability({
        dateFrom: "2026-10-05T00:00:00.000Z",
        dateTo: "2026-10-05T23:59:59.000Z",
        selectedCalendars: [
          {
            externalId: "https://caldav.example.com/calendar/",
            integration: "caldav",
            credentialId: 1,
          },
        ],
      });
      expect(mondayAvailability).toHaveLength(0);

      // Query on Tuesday 2026-10-06: should find the occurrence
      vi.mocked(fetchCalendarObjects).mockResolvedValueOnce([
        {
          data: mockRecurringIcs,
          url: "https://caldav.example.com/events/recurring.ics",
          etag: "12345",
        } as any,
      ]);

      const tuesdayAvailability = await service.getAvailability({
        dateFrom: "2026-10-06T00:00:00.000Z",
        dateTo: "2026-10-06T23:59:59.000Z",
        selectedCalendars: [
          {
            externalId: "https://caldav.example.com/calendar/",
            integration: "caldav",
            credentialId: 1,
          },
        ],
      });
      expect(tuesdayAvailability).toHaveLength(1);
      expect(tuesdayAvailability[0].start).toBe("2026-10-06T13:00:00.000Z");
      expect(tuesdayAvailability[0].end).toBe("2026-10-06T14:00:00.000Z");
    });

    it("should correctly evaluate recurrences starting more than 5000 days before requested window", async () => {
      const service = new TestCalendarService();

      // Recurrence starts in 2010 (>5000 days prior to 2026)
      const mockLongRunningRecurringIcs = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:long-running-daily@example.com
DTSTART:20100101T090000Z
DTEND:20100101T100000Z
RRULE:FREQ=DAILY
SUMMARY:Daily Standup Since 2010
TRANSP:OPAQUE
END:VEVENT
END:VCALENDAR`;

      vi.mocked(fetchCalendarObjects).mockResolvedValueOnce([
        {
          data: mockLongRunningRecurringIcs,
          url: "https://caldav.example.com/events/longrunning.ics",
          etag: "54321",
        } as any,
      ]);

      const availability = await service.getAvailability({
        dateFrom: "2026-09-20T00:00:00.000Z",
        dateTo: "2026-09-20T23:59:59.000Z",
        selectedCalendars: [
          {
            externalId: "https://caldav.example.com/calendar/",
            integration: "caldav",
            credentialId: 1,
          },
        ],
      });

      expect(availability).toHaveLength(1);
      expect(availability[0].start).toBe("2026-09-20T09:00:00.000Z");
      expect(availability[0].end).toBe("2026-09-20T10:00:00.000Z");
    });
  });
});


describe("CalendarService - getAvailability - PARTSTAT filtering", () => {
  const CREDENTIAL_EMAIL = "test@example.com";
  const CALENDAR_URL = "https://caldav.example.com/calendar/";

  const buildIcsPayload = ({
    partstat,
    includeAttendee = true,
  }: {
    partstat?: "NEEDS-ACTION" | "ACCEPTED" | "DECLINED" | "TENTATIVE";
    includeAttendee?: boolean;
  }) => {
    const attendeeLine = includeAttendee
      ? `ATTENDEE;CN=Test User;PARTSTAT=${partstat}:mailto:${CREDENTIAL_EMAIL}`
      : "";
    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Test//Test//EN",
      "BEGIN:VEVENT",
      "UID:invited-event-1@example.com",
      "DTSTAMP:20260101T000000Z",
      "DTSTART;VALUE=DATE:20260525",
      "DTEND;VALUE=DATE:20260526",
      "SUMMARY:All-day invite",
      "TRANSP:OPAQUE",
      "ORGANIZER;CN=Alice:mailto:alice@example.com",
      attendeeLine,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .filter(Boolean)
      .join("\r\n");
  };

  const mockFetchReturning = (icsPayload: string) => {
    vi.mocked(fetchCalendarObjects).mockResolvedValue([
      {
        url: `${CALENDAR_URL}invited-event-1.ics`,
        etag: "etag-1",
        data: icsPayload,
      },
    ] as unknown as Awaited<ReturnType<typeof fetchCalendarObjects>>);
  };

  const callGetAvailability = (service: TestCalendarService) =>
    service.getAvailability({
      dateFrom: "2026-05-20T00:00:00Z",
      dateTo: "2026-05-30T00:00:00Z",
      // No userId on the selected calendar → skips the prisma timezone lookup
      selectedCalendars: [{ externalId: CALENDAR_URL, integration: "caldav_calendar" }],
      mode: "slots",
    });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // Repro of the reported bug. Currently FAILS on main — the invited-but-unanswered
  // event comes through as busy because the reader only checks TRANSP, never PARTSTAT.
  it("skips events where the user's PARTSTAT is NEEDS-ACTION", async () => {
    const service = new TestCalendarService();
    mockFetchReturning(buildIcsPayload({ partstat: "NEEDS-ACTION" }));

    const busy = await callGetAvailability(service);

    expect(busy).toEqual([]);
  });

  it("skips events where the user's PARTSTAT is DECLINED", async () => {
    const service = new TestCalendarService();
    mockFetchReturning(buildIcsPayload({ partstat: "DECLINED" }));

    const busy = await callGetAvailability(service);

    expect(busy).toEqual([]);
  });

  it("keeps events where the user's PARTSTAT is ACCEPTED", async () => {
    const service = new TestCalendarService();
    mockFetchReturning(buildIcsPayload({ partstat: "ACCEPTED" }));

    const busy = await callGetAvailability(service);

    expect(busy).toHaveLength(1);
  });

  // TENTATIVE is intentionally treated as busy (matches Google's default).
  // This test guards against a future change that would also skip Tentative.
  it("keeps events where the user's PARTSTAT is TENTATIVE", async () => {
    const service = new TestCalendarService();
    mockFetchReturning(buildIcsPayload({ partstat: "TENTATIVE" }));

    const busy = await callGetAvailability(service);

    expect(busy).toHaveLength(1);
  });

  it("keeps events with no attendees (self-created events)", async () => {
    const service = new TestCalendarService();
    mockFetchReturning(buildIcsPayload({ includeAttendee: false }));

    const busy = await callGetAvailability(service);

    expect(busy).toHaveLength(1);
  });
});

describe("CalendarService - bounded work and guarded requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const daily = (index: number, dtstart: string) => `BEGIN:VEVENT
UID:bomb-${index}@example.com
DTSTART:${dtstart}T${String(index % 24).padStart(2, "0")}0000Z
DTEND:${dtstart}T${String(index % 24).padStart(2, "0")}3000Z
RRULE:FREQ=DAILY
SUMMARY:Daily
END:VEVENT`;

  const query = (ics: string) => {
    vi.mocked(fetchCalendarObjects).mockResolvedValueOnce([
      { data: ics, url: "https://caldav.example.com/events/bomb.ics", etag: "1" } as any,
    ]);
    return new TestCalendarService().getAvailability({
      dateFrom: "2026-10-06T00:00:00.000Z",
      dateTo: "2026-10-06T23:59:59.000Z",
      selectedCalendars: [
        { externalId: "https://caldav.example.com/calendar/", integration: "caldav", credentialId: 1 },
      ],
    });
  };

  it("stops when the events of one answer need more expansion steps than a lookup may spend", async () => {
    // 20 series from 1800: 50 000 steps each within the per-event bound, a million in total
    const events = Array.from({ length: 20 }, (_, i) => daily(i, "18000101")).join("\n");
    const iterate = vi.spyOn(ICAL.RecurExpansion.prototype, "next");
    try {
      await expect(query(`BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//x//EN\n${events}\nEND:VCALENDAR`)).rejects.toThrow(
        /steps to expand|too long/
      );
      expect(iterate.mock.calls.length).toBeLessThanOrEqual(CALDAV_MAX_ITERATIONS_PER_LOOKUP + 1);
    } finally {
      iterate.mockRestore();
    }
  }, 120_000);

  it("stops when the time budget of the lookup is used up", async () => {
    const realNow = Date.now;
    let calls = 0;
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => realNow() + calls++ * 2_000);
    try {
      const events = Array.from({ length: 5 }, (_, i) => daily(i, "20260101")).join("\n");
      await expect(query(`BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//x//EN\n${events}\nEND:VCALENDAR`)).rejects.toThrow(
        "too long"
      );
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("hands tsdav a fetch of its own for every request, so that no request uses the unguarded global fetch", async () => {
    class DiscoveringService extends BaseCalendarService {
      constructor() {
        super(
          {
            id: 1,
            type: "caldav_calendar",
            delegationCredentialId: null,
            user: { email: "test@example.com" },
            userId: 1,
            teamId: null,
            appId: "caldav",
            invalid: false,
            key: { username: "test", password: "test", url: "https://caldav.example.com" } as never,
          },
          "caldav",
          "https://caldav.example.com"
        );
      }
    }
    vi.mocked(createAccount).mockResolvedValue({ serverUrl: "https://caldav.example.com" } as never);
    vi.mocked(fetchCalendars).mockResolvedValue([]);
    vi.mocked(fetchCalendarObjects).mockResolvedValue([]);
    const service = new DiscoveringService();

    await service.listCalendars();
    await service.getAvailability({
      dateFrom: "2026-10-06T00:00:00.000Z",
      dateTo: "2026-10-06T23:59:59.000Z",
      selectedCalendars: [
        { externalId: "https://caldav.example.com/calendar/", integration: "caldav", credentialId: 1 },
      ],
    });

    const injected = [
      vi.mocked(createAccount).mock.calls[0][0].fetch,
      vi.mocked(fetchCalendars).mock.calls[0][0]?.fetch,
      vi.mocked(fetchCalendarObjects).mock.calls[0][0].fetch,
    ];
    for (const fetchOverride of injected) {
      expect(typeof fetchOverride).toBe("function");
      expect(fetchOverride).not.toBe(globalThis.fetch);
    }

    // The injected fetch refuses internal targets before anything is sent
    const globalFetch = vi.fn();
    vi.stubGlobal("fetch", globalFetch);
    try {
      const guardedFetch = injected[0] as typeof fetch;
      await expect(guardedFetch("http://169.254.169.254/latest/meta-data/", { method: "PROPFIND" })).rejects.toThrow(
        "not allowed"
      );
      await expect(guardedFetch("http://10.13.37.91:18081/internal-via-principal-href/")).rejects.toThrow("not allowed");
      expect(globalFetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
