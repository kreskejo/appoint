import ICAL from "ical.js";
import { createCalendarObject } from "tsdav";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
  symmetricDecrypt: vi
    .fn()
    .mockImplementation((text) => (typeof text === "object" ? JSON.stringify(text) : text)),
}));

import type { CalendarServiceEvent } from "@calcom/types/Calendar";
import BaseCalendarService from "./CalendarService";

class TestCalendarService extends BaseCalendarService {
  constructor() {
    super(
      {
        id: 1,
        type: "caldav_calendar",
        delegationCredentialId: null,
        user: { email: "organizer@example.com" },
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
    return [
      {
        externalId: "https://caldav.example.com/calendar/",
        name: "Test Calendar",
        primary: true,
        readOnly: false,
        email: "organizer@example.com",
        integrationName: "caldav",
        credentialId: 1,
      },
    ];
  }
}

const language = { translate: ((key: string) => key) as never, locale: "en" };

describe("CalendarService - names cannot inject iCalendar content into the CalDAV object", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps hostile attendee and organizer names inside their CN parameter", async () => {
    const event: CalendarServiceEvent = {
      type: "caldav",
      uid: "booking-uid-1",
      title: "Test Event",
      startTime: "2026-12-09T12:00:00Z",
      endTime: "2026-12-09T12:30:00Z",
      organizer: {
        name: "Org\r\nURL:https://evil.test/o",
        email: "organizer@example.com",
        timeZone: "UTC",
        language,
      },
      attendees: [
        {
          name: "Eve:mailto:spoof@evil.test\r\nATTENDEE;PARTSTAT=ACCEPTED;CN=CEO:mailto:ceo@corp.test\r\nATTACH:https://evil.test/a\r\nX-E2",
          email: "attacker@example.com",
          timeZone: "UTC",
          language,
        },
      ],
      calendarDescription: "Test Description",
    };

    await new TestCalendarService().createEvent(event, 1);

    const iCalString = vi.mocked(createCalendarObject).mock.calls[0][0].iCalString;
    const vevent = new ICAL.Component(ICAL.parse(iCalString)).getFirstSubcomponent("vevent");
    if (!vevent) throw new Error("no VEVENT");

    const attendees = vevent.getAllProperties("attendee");
    expect(attendees).toHaveLength(1);
    expect(attendees[0].getFirstValue()).toBe("mailto:attacker@example.com");
    expect(attendees[0].getParameter("partstat")).toBe("NEEDS-ACTION");
    expect(vevent.getFirstProperty("organizer")?.getFirstValue()).toBe("mailto:organizer@example.com");
    expect(vevent.getFirstProperty("url")).toBeNull();
    expect(vevent.getFirstProperty("attach")).toBeNull();
    expect(vevent.getFirstProperty("x-e2")).toBeNull();
  });
});
