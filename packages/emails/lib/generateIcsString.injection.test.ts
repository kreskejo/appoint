import ICAL from "ical.js";
import { describe, expect, it } from "vitest";

import { buildCalendarEvent, buildPerson } from "@calcom/lib/test/builder";

import generateIcsString from "./generateIcsString";

/** Parses the invite the way a calendar client does and returns the VEVENT. */
const parseEvent = (ics: string) => {
  const vcalendar = new ICAL.Component(ICAL.parse(ics));
  const vevents = vcalendar.getAllSubcomponents("vevent");
  expect(vevents).toHaveLength(1);
  return vevents[0];
};

const unfold = (ics: string) => ics.replace(/\r\n[ \t]/g, "");

describe("generateIcsString - names cannot inject iCalendar content", () => {
  it("keeps a name with CR/LF, ':' and ';' inside the CN parameter of its own attendee", () => {
    const name =
      "Eve:mailto:e2spoof@evil.test\r\nATTENDEE;PARTSTAT=ACCEPTED;CN=CEO:mailto:ceo@corp.test\r\nURL:https://evil.test/e2\r\nX-E2";
    const event = buildCalendarEvent({
      iCalSequence: 0,
      organizer: buildPerson({ name: "Pro Example", email: "pro@example.com" }),
      attendees: [buildPerson({ name, email: "e2a@attacker.test" })],
    });

    const ics = generateIcsString({ event, status: "CONFIRMED" });
    if (!ics) throw new Error("no ics");

    const lines = unfold(ics).split("\r\n");
    expect(lines.filter((line) => line.startsWith("ATTENDEE"))).toHaveLength(1);
    expect(lines.some((line) => line.startsWith("URL"))).toBe(false);
    expect(lines.some((line) => line.startsWith("X-E2"))).toBe(false);

    const vevent = parseEvent(ics);
    const attendees = vevent.getAllProperties("attendee");
    expect(attendees).toHaveLength(1);
    expect(attendees[0].getFirstValue()).toBe("mailto:e2a@attacker.test");
    expect(attendees[0].getParameter("partstat")).toBe("ACCEPTED");
    expect(attendees[0].getParameter("cn")).toBe(
      "Eve:mailto:e2spoof@evil.test ATTENDEE;PARTSTAT=ACCEPTED;CN=CEO:mailto:ceo@corp.test URL:https://evil.test/e2 X-E2"
    );
    expect(vevent.getFirstProperty("url")).toBeNull();
  });

  it("does not let a bare ':' or ';' rewrite the attendee address or parameters", () => {
    const event = buildCalendarEvent({
      iCalSequence: 0,
      attendees: [
        buildPerson({ name: "Eve:mailto:spoof@evil.test", email: "a@attacker.test" }),
        buildPerson({ name: 'Mallory";PARTSTAT=DECLINED;X="', email: "b@attacker.test" }),
      ],
    });

    const ics = generateIcsString({ event, status: "CONFIRMED" });
    if (!ics) throw new Error("no ics");

    const attendees = parseEvent(ics).getAllProperties("attendee");
    expect(attendees.map((attendee) => attendee.getFirstValue())).toEqual([
      "mailto:a@attacker.test",
      "mailto:b@attacker.test",
    ]);
    expect(attendees.map((attendee) => attendee.getParameter("partstat"))).toEqual(["ACCEPTED", "ACCEPTED"]);
    expect(attendees[0].getParameter("cn")).toBe("Eve:mailto:spoof@evil.test");
  });

  it("sanitises organizer and team member names the same way", () => {
    const event = buildCalendarEvent({
      iCalSequence: 0,
      organizer: buildPerson({ name: "Org\r\nURL:https://evil.test/o", email: "org@example.com" }),
      attendees: [buildPerson({ name: "Booker", email: "booker@example.com" })],
      team: {
        id: 1,
        name: "Team",
        members: [buildPerson({ name: "Member\r\nATTACH:https://evil.test/m", email: "member@example.com" })],
      },
    });

    const ics = generateIcsString({ event, status: "CONFIRMED" });
    if (!ics) throw new Error("no ics");

    const vevent = parseEvent(ics);
    expect(vevent.getFirstProperty("url")).toBeNull();
    expect(vevent.getFirstProperty("attach")).toBeNull();
    expect(vevent.getFirstProperty("organizer")?.getFirstValue()).toBe("mailto:org@example.com");
    expect(vevent.getAllProperties("attendee").map((attendee) => attendee.getFirstValue())).toEqual([
      "mailto:booker@example.com",
      "mailto:member@example.com",
    ]);
  });

  it("writes ordinary names exactly as before", () => {
    const event = buildCalendarEvent({
      iCalSequence: 0,
      organizer: buildPerson({ name: "Pro Example", email: "pro@example.com" }),
      attendees: [buildPerson({ name: "Zoë O'Neill", email: "zoe@example.com" })],
    });

    const ics = unfold(generateIcsString({ event, status: "CONFIRMED" }) ?? "");

    expect(ics).toContain("ORGANIZER;CN=Pro Example:mailto:pro@example.com");
    expect(ics).toContain("PARTSTAT=ACCEPTED;CN=Zoë O'Neill:mailto:zoe@example.com");
  });
});
