import { createAccount, fetchCalendarObjects, fetchCalendars } from "tsdav";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("tsdav", () => ({
  createAccount: vi.fn(),
  fetchCalendars: vi.fn(),
  fetchCalendarObjects: vi.fn(),
  createCalendarObject: vi.fn().mockResolvedValue({ ok: true }),
  updateCalendarObject: vi.fn().mockResolvedValue({ status: 200 }),
  deleteCalendarObject: vi.fn(),
  getBasicAuthHeaders: vi.fn().mockReturnValue({ authorization: "Basic dGVzdDp0ZXN0" }),
}));

vi.mock("@calcom/lib/crypto", () => ({
  symmetricDecrypt: vi
    .fn()
    .mockImplementation((text) => (typeof text === "object" ? JSON.stringify(text) : text)),
}));

vi.mock("@calcom/prisma", () => ({
  default: { user: { findUnique: async () => ({ timeZone: "UTC" }) } },
}));

import BaseCalendarService, { CALDAV_MAX_ITERATIONS_PER_LOOKUP } from "./CalendarService";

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
        key: { username: "test", password: "test", url: "https://caldav.example.com" },
        // biome-ignore lint/suspicious/noExplicitAny: test credential
      } as any,
      "caldav",
      "https://caldav.example.com"
    );
  }
}

const selectedCalendars = [
  { externalId: "https://caldav.example.com/calendar/", integration: "caldav", credentialId: 1, userId: 1 },
];

describe("CalDAV requests go through the guarded fetch", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gives tsdav a fetch for discovery, calendar listing and object queries instead of the global one", async () => {
    vi.mocked(createAccount).mockResolvedValue({} as never);
    vi.mocked(fetchCalendars).mockResolvedValue([]);
    vi.mocked(fetchCalendarObjects).mockResolvedValue([]);
    const service = new TestCalendarService();

    await service.listCalendars();
    await service.getAvailability({
      dateFrom: "2026-10-06T00:00:00.000Z",
      dateTo: "2026-10-07T00:00:00.000Z",
      selectedCalendars,
    } as never);

    const injected = [
      vi.mocked(createAccount).mock.calls[0][0].fetch,
      vi.mocked(fetchCalendars).mock.calls[0][0]?.fetch,
      vi.mocked(fetchCalendarObjects).mock.calls[0][0].fetch,
    ];
    for (const injectedFetch of injected) {
      expect(typeof injectedFetch).toBe("function");
      expect(injectedFetch).not.toBe(globalThis.fetch);
    }
  });

  it("that fetch refuses an absolute href a CalDAV server sends to reach an internal address", async () => {
    vi.mocked(createAccount).mockResolvedValue({} as never);
    await new TestCalendarService().listCalendars().catch(() => undefined);
    const injectedFetch = vi.mocked(createAccount).mock.calls[0][0].fetch as typeof fetch;

    for (const href of [
      "http://10.13.37.91:18081/internal-via-principal-href/",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::1]:6379/",
      "http://localhost:5432/",
    ]) {
      await expect(injectedFetch(href, { method: "PROPFIND", body: "<x/>" }), href).rejects.toThrow(
        /not allowed/
      );
    }
    expect(fetchMock).not.toHaveBeenCalled();

    // a public server is still reached, with the caller's request unchanged
    await injectedFetch("https://caldav.example.com/dav/", { method: "PROPFIND", headers: { depth: "0" } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "PROPFIND", headers: { depth: "0" } });
  });

  it("does not follow a discovery redirect to an internal address", async () => {
    vi.mocked(createAccount).mockResolvedValue({} as never);
    await new TestCalendarService().listCalendars().catch(() => undefined);
    const injectedFetch = vi.mocked(createAccount).mock.calls[0][0].fetch as typeof fetch;
    fetchMock.mockResolvedValue(
      new Response(null, { status: 302, headers: { location: "http://10.13.37.91:18081/internal/" } })
    );

    await expect(injectedFetch("https://caldav.example.com/calendars/")).rejects.toThrow(/not allowed/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("CalDAV recurring expansion has one budget per lookup", () => {
  const daily = (uid: number) => `BEGIN:VEVENT
UID:bomb-${uid}@example.com
DTSTART:18000101T${String(uid % 24).padStart(2, "0")}0000Z
DURATION:PT1H
RRULE:FREQ=DAILY
SUMMARY:x
END:VEVENT`;

  it("fails the lookup instead of walking 50 000 steps for each of many events", async () => {
    // 20 events of 95 bytes were one million iterator steps (19 s of blocked server) before the budget
    const events = Array.from({ length: 20 }, (_, i) => daily(i)).join("\n");
    vi.mocked(fetchCalendarObjects).mockResolvedValue([
      {
        data: `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//t//EN\n${events}\nEND:VCALENDAR`,
        url: "https://caldav.example.com/calendar/bomb.ics",
        etag: "1",
      } as never,
    ]);
    const ICAL = (await import("ical.js")).default;
    const steps = vi.spyOn(ICAL.RecurExpansion.prototype, "next");
    try {
      await expect(
        new TestCalendarService().getAvailability({
          dateFrom: "2026-10-06T00:00:00.000Z",
          dateTo: "2026-10-06T23:59:59.000Z",
          selectedCalendars,
        } as never)
      ).rejects.toThrow(/steps to expand|too long/);
      expect(steps.mock.calls.length).toBeLessThanOrEqual(CALDAV_MAX_ITERATIONS_PER_LOOKUP + 1);
    } finally {
      steps.mockRestore();
    }
  }, 120_000);
});
