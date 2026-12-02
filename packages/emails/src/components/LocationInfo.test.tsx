import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { CalendarEvent } from "@calcom/types/Calendar";

import { LocationInfo } from "./LocationInfo";

const t = ((key: string) => key) as never;
const render = (calEvent: Partial<CalendarEvent>) =>
  renderToStaticMarkup(<LocationInfo calEvent={calEvent as CalendarEvent} t={t} />);

const answer = (value: string, optionValue: string) =>
  ({ location: { label: "location", value: { value, optionValue } } }) as CalendarEvent["responses"];

describe("LocationInfo", () => {
  it("shows a link the booker typed as text, not as the meeting URL", () => {
    for (const type of ["somewhereElse", "attendeeInPerson"]) {
      const html = render({
        location: "https://evil.test/join",
        responses: answer(type, "https://evil.test/join"),
      });

      expect(html).toContain("https://evil.test/join");
      expect(html).not.toContain("meeting_url");
      expect(html).not.toContain("<a ");
    }
  });

  it("keeps the organizer's link and conferencing links as the meeting URL", () => {
    const organizerLink = render({
      location: "https://meet.example.com/room",
      responses: answer("link", ""),
    });
    expect(organizerLink).toContain("meeting_url");
    expect(organizerLink).toContain(`href="https://meet.example.com/room"`);

    const video = render({
      location: "integrations:zoom",
      videoCallData: { type: "zoom_video", url: "https://zoom.example/j/1", id: "1", password: "" },
      responses: answer("integrations:zoom", ""),
    });
    expect(video).toContain(`href="https://zoom.example/j/1"`);
  });

  it("keeps the phone number of the attendee as a tel: link", () => {
    expect(render({ location: "+4930123456", responses: answer("phone", "+4930123456") })).toContain(
      `href="tel:+4930123456"`
    );
  });
});
