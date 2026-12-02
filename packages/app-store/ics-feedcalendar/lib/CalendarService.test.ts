import type { CredentialPayload } from "@calcom/types/Credential";
import { afterEach, describe, expect, it, vi } from "vitest";

const mockUser = vi.hoisted(() => ({ timeZone: "UTC" as string | null }));

const { feedUrls } = vi.hoisted(() => ({ feedUrls: ["https://feed.example/calendar.ics"] }));

vi.mock("@calcom/lib/crypto", () => ({
  symmetricDecrypt: () => JSON.stringify({ urls: feedUrls }),
}));
vi.mock("@calcom/prisma", () => ({
  default: { user: { findUnique: async () => ({ timeZone: mockUser.timeZone }) } },
}));

import createCalendarService, {
  ICS_EXPANSION_TIME_BUDGET_MS,
  ICS_MAX_EVENTS_PER_LOOKUP,
  ICS_MAX_FEED_BYTES,
  ICS_MAX_FEEDS,
  ICS_MAX_OCCURRENCES_PER_LOOKUP,
} from "./CalendarService";

type EventOptions = { tzid?: string; utc?: boolean; start: string; end: string; rrule?: string };

const vevent = (uid: string, { tzid, utc, start, end, rrule }: EventOptions) => {
  const suffix = utc ? "Z" : "";
  const params = tzid ? `;TZID=${tzid}` : "";
  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    "DTSTAMP:20250101T000000Z",
    `DTSTART${params}:${start}${suffix}`,
    `DTEND${params}:${end}${suffix}`,
    ...(rrule ? [`RRULE:${rrule}`] : []),
    `SUMMARY:${uid}`,
    "END:VEVENT",
  ].join("\r\n");
};

// A VTIMEZONE with real DST rules, as exported by Outlook or Google.
const londonVtimezone = [
  "BEGIN:VTIMEZONE",
  "TZID:Europe/London",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0000",
  "TZOFFSETTO:+0100",
  "TZNAME:BST",
  "DTSTART:19700329T010000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0000",
  "TZNAME:GMT",
  "DTSTART:19701025T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
].join("\r\n");

const feed = (...parts: string[]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//test//EN", ...parts, "END:VCALENDAR"].join("\r\n");

const getBusy = async (
  ics: string,
  {
    dateFrom = "2025-01-01T00:00:00.000Z",
    dateTo = "2026-01-01T00:00:00.000Z",
    userTimeZone = "UTC",
  }: { dateFrom?: string; dateTo?: string; userTimeZone?: string | null } = {}
) => {
  mockUser.timeZone = userTimeZone;
  vi.stubGlobal("fetch", async () => ({ status: 200, headers: new Headers(), text: async () => ics }));
  try {
    const service = createCalendarService({ key: "key" } as unknown as CredentialPayload);
    return await service.getAvailability({
      dateFrom,
      dateTo,
      selectedCalendars: [{ userId: 1 }],
    } as never);
  } finally {
    vi.unstubAllGlobals();
  }
};

const startsOf = (busy: Awaited<ReturnType<typeof getBusy>>) =>
  Object.fromEntries(busy.map((event) => [event.title, event.start]));

describe("ICSFeedCalendarService.getAvailability timezones", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("feed names a TZID without defining a VTIMEZONE", () => {
    it("converts a single event from its own zone", async () => {
      const busy = await getBusy(
        feed(vevent("london", { tzid: "Europe/London", start: "20250528T120000", end: "20250528T140000" }))
      );

      expect(busy).toEqual([
        { title: "london", start: "2025-05-28T11:00:00.000Z", end: "2025-05-28T13:00:00.000Z" },
      ]);
    });

    it("keeps events from different zones apart", async () => {
      const events = [
        vevent("london", { tzid: "Europe/London", start: "20250528T120000", end: "20250528T140000" }),
        vevent("denver", { tzid: "America/Denver", start: "20250529T120000", end: "20250529T140000" }),
      ];
      const expected = { london: "2025-05-28T11:00:00.000Z", denver: "2025-05-29T18:00:00.000Z" };

      expect(startsOf(await getBusy(feed(...events)))).toEqual(expected);
      expect(startsOf(await getBusy(feed(...[...events].reverse())))).toEqual(expected);
    });

    it("does not stack the same wall-clock time in two zones on top of each other", async () => {
      const busy = await getBusy(
        feed(
          vevent("helsinki", { tzid: "Europe/Helsinki", start: "20250530T100000", end: "20250530T110000" }),
          vevent("london", { tzid: "Europe/London", start: "20250530T100000", end: "20250530T110000" })
        )
      );

      expect(startsOf(busy)).toEqual({
        helsinki: "2025-05-30T07:00:00.000Z",
        london: "2025-05-30T09:00:00.000Z",
      });
    });

    it("applies the offset in force on each event's own date", async () => {
      const busy = await getBusy(
        feed(
          vevent("summer", { tzid: "Europe/London", start: "20250528T120000", end: "20250528T140000" }),
          vevent("winter", { tzid: "Europe/London", start: "20251210T120000", end: "20251210T140000" }),
          vevent("sydney-summer", {
            tzid: "Australia/Sydney",
            start: "20251210T120000",
            end: "20251210T140000",
          }),
          vevent("sydney-winter", {
            tzid: "Australia/Sydney",
            start: "20250610T120000",
            end: "20250610T140000",
          })
        )
      );

      expect(startsOf(busy)).toEqual({
        summer: "2025-05-28T11:00:00.000Z",
        winter: "2025-12-10T12:00:00.000Z",
        "sydney-summer": "2025-12-10T01:00:00.000Z",
        "sydney-winter": "2025-06-10T02:00:00.000Z",
      });
    });

    it("handles zones with a half-hour offset", async () => {
      const busy = await getBusy(
        feed(
          vevent("kolkata", { tzid: "Asia/Kolkata", start: "20250528T120000", end: "20250528T130000" }),
          vevent("st-johns", { tzid: "America/St_Johns", start: "20250528T120000", end: "20250528T130000" })
        )
      );

      expect(startsOf(busy)).toEqual({
        kolkata: "2025-05-28T06:30:00.000Z",
        "st-johns": "2025-05-28T14:30:00.000Z",
      });
    });

    it("applies the offset of each occurrence of a recurring event across a DST change", async () => {
      const busy = await getBusy(
        feed(
          vevent("weekly", {
            tzid: "Europe/London",
            start: "20250312T120000",
            end: "20250312T130000",
            rrule: "FREQ=WEEKLY;COUNT=4",
          })
        ),
        { dateFrom: "2025-03-12T00:00:00.000Z", dateTo: "2025-04-30T00:00:00.000Z" }
      );

      // Clocks go forward on 30 March, so the 2 April occurrence is an hour earlier in UTC.
      expect(busy.map((event) => event.start)).toEqual([
        "2025-03-12T12:00:00.000Z",
        "2025-03-19T12:00:00.000Z",
        "2025-03-26T12:00:00.000Z",
        "2025-04-02T11:00:00.000Z",
      ]);
    });

    it("keeps UTC events as they are next to events in other zones", async () => {
      const busy = await getBusy(
        feed(
          vevent("denver", { tzid: "America/Denver", start: "20250529T120000", end: "20250529T130000" }),
          vevent("utc", { utc: true, start: "20250529T120000", end: "20250529T130000" })
        )
      );

      expect(startsOf(busy)).toEqual({
        denver: "2025-05-29T18:00:00.000Z",
        utc: "2025-05-29T12:00:00.000Z",
      });
    });

    it("places events without any zone in the user's time zone", async () => {
      const busy = await getBusy(
        feed(vevent("floating", { start: "20250528T120000", end: "20250528T130000" })),
        {
          userTimeZone: "America/New_York",
        }
      );

      expect(startsOf(busy)).toEqual({ floating: "2025-05-28T16:00:00.000Z" });
    });

    it("does not throw on a zone name that is not an IANA zone", async () => {
      const busy = await getBusy(
        feed(
          vevent("windows-name", {
            tzid: "W. Europe Standard Time",
            start: "20250528T120000",
            end: "20250528T130000",
          }),
          vevent("denver", { tzid: "America/Denver", start: "20250529T120000", end: "20250529T130000" })
        )
      );

      expect(busy).toHaveLength(2);
      expect(startsOf(busy).denver).toBe("2025-05-29T18:00:00.000Z");
    });
  });

  describe("feed defines a VTIMEZONE", () => {
    it("uses its rules for events on both sides of a DST change", async () => {
      const busy = await getBusy(
        feed(
          londonVtimezone,
          vevent("summer", { tzid: "Europe/London", start: "20250528T120000", end: "20250528T140000" }),
          vevent("winter", { tzid: "Europe/London", start: "20251210T120000", end: "20251210T140000" })
        )
      );

      expect(startsOf(busy)).toEqual({
        summer: "2025-05-28T11:00:00.000Z",
        winter: "2025-12-10T12:00:00.000Z",
      });
    });

    it("does not apply it to an event in a zone the feed does not define", async () => {
      const busy = await getBusy(
        feed(
          londonVtimezone,
          vevent("london", { tzid: "Europe/London", start: "20250528T120000", end: "20250528T140000" }),
          vevent("denver", { tzid: "America/Denver", start: "20250529T120000", end: "20250529T140000" })
        )
      );

      expect(startsOf(busy)).toEqual({
        london: "2025-05-28T11:00:00.000Z",
        denver: "2025-05-29T18:00:00.000Z",
      });
    });
  });

  describe("logging", () => {
    it("logs a zone name that is not an IANA zone once per event, not once per occurrence", async () => {
      const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

      await getBusy(
        feed(
          vevent("weekly", {
            tzid: "W. Europe Standard Time",
            start: "20250312T120000",
            end: "20250312T130000",
            rrule: "FREQ=WEEKLY;COUNT=6",
          })
        ),
        { dateFrom: "2025-03-12T00:00:00.000Z", dateTo: "2025-05-01T00:00:00.000Z" }
      );

      const timezoneErrors = log.mock.calls.filter(([message]) => message === "error in adding vtimezone");
      expect(timezoneErrors).toHaveLength(1);
    });

    it("reports when no time zone can be found for an event", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => undefined);

      await getBusy(feed(vevent("floating", { start: "20250528T120000", end: "20250528T130000" })), {
        userTimeZone: null,
      });

      expect(error).toHaveBeenCalledWith("No timezone found");
    });
  });
});

describe("ICSFeedCalendarService feed requests", () => {
  it("bounds each feed request with an abort signal", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      status: 200,
      headers: new Headers(),
      text: async () => feed(""),
    }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const service = createCalendarService({ key: "key" } as unknown as CredentialPayload);
      await service.getAvailability({
        dateFrom: "2025-01-01T00:00:00.000Z",
        dateTo: "2025-02-01T00:00:00.000Z",
        selectedCalendars: [{ userId: 1 }],
      } as never);
    } finally {
      vi.unstubAllGlobals();
    }

    expect(fetchMock).toHaveBeenCalled();
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });
});

describe("ICSFeedCalendarService feed URL checks", () => {
  const lookup = async (fetchMock: ReturnType<typeof vi.fn>, urls: string[]) => {
    vi.stubGlobal("fetch", fetchMock);
    feedUrls.splice(0, feedUrls.length, ...urls);
    try {
      const service = createCalendarService({ key: "key" } as unknown as CredentialPayload);
      return await service.getAvailability({
        dateFrom: "2025-01-01T00:00:00.000Z",
        dateTo: "2025-02-01T00:00:00.000Z",
        selectedCalendars: [{ userId: 1 }],
      } as never);
    } finally {
      vi.unstubAllGlobals();
      feedUrls.splice(0, feedUrls.length, "https://feed.example/calendar.ics");
    }
  };

  const ok = (body: string) => ({ status: 200, headers: new Headers(), text: async () => body });
  const redirectTo = (location: string) => ({
    status: 302,
    headers: new Headers({ location }),
    text: async () => "",
  });

  it("does not request a cloud metadata address", async () => {
    const fetchMock = vi.fn(async () => ok(feed("")));

    await lookup(fetchMock, ["http://169.254.169.254/latest/meta-data/"]);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does not follow a redirect from a public feed to a cloud metadata address", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.startsWith("https://feed.example") ? redirectTo("http://169.254.169.254/latest/meta-data/") : ok("x")
    );

    await lookup(fetchMock, ["https://feed.example/calendar.ics"]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("still follows a redirect to another allowed feed URL", async () => {
    const event = vevent("moved", { tzid: "Europe/London", start: "20250115T120000", end: "20250115T130000" });
    const fetchMock = vi.fn(async (url: string) =>
      url === "https://feed.example/calendar.ics" ? redirectTo("/v2/calendar.ics") : ok(feed(event))
    );

    const busy = await lookup(fetchMock, ["https://feed.example/calendar.ics"]);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://feed.example/calendar.ics",
      "https://feed.example/v2/calendar.ics",
    ]);
    expect(busy).toHaveLength(1);
  });
});

describe("ICSFeedCalendarService total work per lookup", () => {
  const lookup = async (body: string | ((url: string) => string), urls?: string[], range = ["2026-12-01", "2027-12-31"]) => {
    const fetchMock = vi.fn(async (url: string) => ({
      status: 200,
      headers: new Headers(),
      text: async () => (typeof body === "string" ? body : body(url)),
    }));
    vi.stubGlobal("fetch", fetchMock);
    if (urls) feedUrls.splice(0, feedUrls.length, ...urls);
    try {
      const service = createCalendarService({ key: "key" } as unknown as CredentialPayload);
      const busy = await service.getAvailability({
        dateFrom: `${range[0]}T00:00:00.000Z`,
        dateTo: `${range[1]}T00:00:00.000Z`,
        selectedCalendars: [{ userId: 1 }],
      } as never);
      return { busy, fetchMock };
    } finally {
      vi.unstubAllGlobals();
      feedUrls.splice(0, feedUrls.length, "https://feed.example/calendar.ics");
    }
  };

  const dailySeries = (count: number) =>
    feed(
      ...Array.from({ length: count }, (_, i) =>
        vevent(`series-${i}`, {
          tzid: "Europe/Berlin",
          start: `20261201T03${String(i % 60).padStart(2, "0")}00`,
          end: `20261201T04${String(i % 60).padStart(2, "0")}00`,
          rrule: "FREQ=DAILY",
        })
      )
    );

  it("stops when the recurring events of a feed expand to more occurrences than one lookup may produce", async () => {
    // 500 daily series over 13 months: 182 500 occurrences and half a minute of blocked server before the cap
    const started = Date.now();
    await expect(lookup(dailySeries(500))).rejects.toThrow(/occurrences|too long/);
    expect(Date.now() - started).toBeLessThan(ICS_EXPANSION_TIME_BUDGET_MS + 5_000);
  }, 60_000);

  it("counts occurrences across all feeds of the credential, not per feed", async () => {
    const perFeed = Math.ceil(ICS_MAX_OCCURRENCES_PER_LOOKUP / 365 / 4) + 1;
    const urls = Array.from({ length: 5 }, (_, i) => `https://feed.example/${i}.ics`);
    await expect(lookup(dailySeries(perFeed), urls)).rejects.toThrow(/occurrences|too long/);
  }, 60_000);

  it("stops when the feeds hold more events than one lookup may process", async () => {
    const single = vevent("e", { utc: true, start: "20261205T100000", end: "20261205T110000" });
    const body = feed(...Array.from({ length: ICS_MAX_EVENTS_PER_LOOKUP / 2 + 1 }, () => single));
    await expect(lookup(body, ["https://feed.example/a.ics", "https://feed.example/b.ics"])).rejects.toThrow(
      /more than \d+ events|too long/
    );
  }, 60_000);

  it("stops when the time budget of the lookup is used up", async () => {
    const realNow = Date.now;
    let calls = 0;
    // every look at the clock moves it one second ahead
    const nowSpy = vi.spyOn(Date, "now").mockImplementation(() => realNow() + calls++ * 1_000);
    try {
      await expect(lookup(dailySeries(20), undefined, ["2026-12-01", "2026-12-31"])).rejects.toThrow("too long");
    } finally {
      nowSpy.mockRestore();
    }
  });

  it("still returns the busy times of an ordinary feed with recurring events", async () => {
    const { busy } = await lookup(dailySeries(5), undefined, ["2026-12-01", "2026-12-31"]);
    expect(busy.length).toBeGreaterThanOrEqual(5 * 29);
  });

  it("ignores a feed that is larger than the size cap", async () => {
    const event = vevent("big", { utc: true, start: "20261205T100000", end: "20261205T110000" });
    const { busy } = await lookup(feed(event, `X-PADDING:${"a".repeat(ICS_MAX_FEED_BYTES)}`));
    expect(busy).toEqual([]);
  });

  it("requests at most the allowed number of feeds of a stored credential", async () => {
    const urls = Array.from({ length: ICS_MAX_FEEDS + 30 }, (_, i) => `https://feed.example/${i}.ics`);
    const { fetchMock } = await lookup(feed(""), urls);
    expect(fetchMock).toHaveBeenCalledTimes(ICS_MAX_FEEDS);
  });
});
