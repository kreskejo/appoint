import { isUnlistedLocationAllowed } from "@/platform/bookings/lib/unlisted-location";

describe("isUnlistedLocationAllowed", () => {
  it("keeps the deprecated string form working", () => {
    expect(isUnlistedLocationAllowed({ location: "https://example.com/meeting" })).toBe(true);
  });

  it("does not concern the object form, which is checked against the event type", () => {
    expect(isUnlistedLocationAllowed({ location: { type: "link", link: "https://example.com" } })).toBe(false);
  });

  it("does not apply without a location", () => {
    expect(isUnlistedLocationAllowed({ location: undefined })).toBe(false);
    expect(isUnlistedLocationAllowed({ location: "" })).toBe(false);
  });
});
