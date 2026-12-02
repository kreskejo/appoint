import { isApiKeyExpired, resolveReschedulingUserId } from "@/platform/bookings/lib/rescheduling-user";

describe("resolveReschedulingUserId", () => {
  const host = { id: 7, email: "host@example.com" };

  it("does not act as the host when the request only names the host's address", () => {
    expect(
      resolveReschedulingUserId({
        rescheduledBy: host.email,
        attendeeEmail: "attendee@example.com",
        claimedUserId: host.id,
        authenticatedUserId: undefined,
      })
    ).toBeUndefined();
  });

  it("does not act as the host when the request is authenticated as someone else", () => {
    expect(
      resolveReschedulingUserId({
        rescheduledBy: host.email,
        attendeeEmail: "attendee@example.com",
        claimedUserId: host.id,
        authenticatedUserId: 99,
      })
    ).toBeUndefined();
  });

  it("acts as the host when the request is authenticated as the host", () => {
    expect(
      resolveReschedulingUserId({
        rescheduledBy: host.email,
        attendeeEmail: "attendee@example.com",
        claimedUserId: host.id,
        authenticatedUserId: host.id,
      })
    ).toBe(host.id);
  });

  it("acts as nobody when the attendee reschedules", () => {
    expect(
      resolveReschedulingUserId({
        rescheduledBy: "attendee@example.com",
        attendeeEmail: "attendee@example.com",
        claimedUserId: 3,
        authenticatedUserId: 3,
      })
    ).toBeUndefined();
  });
});

describe("isApiKeyExpired", () => {
  const now = new Date("2026-11-24T12:00:00Z");

  it("treats a key without expiry as valid", () => {
    expect(isApiKeyExpired(null, now)).toBe(false);
  });

  it("treats a key that expires later today as valid", () => {
    expect(isApiKeyExpired(new Date("2026-11-24T12:00:01Z"), now)).toBe(false);
  });

  it("treats a key that expired earlier today as expired", () => {
    expect(isApiKeyExpired(new Date("2026-11-24T01:00:00Z"), now)).toBe(true);
    expect(isApiKeyExpired(new Date("2026-11-24T12:00:00Z"), now)).toBe(true);
  });

  it("treats a key that expired on an earlier day as expired", () => {
    expect(isApiKeyExpired(new Date("2026-11-20T23:00:00Z"), now)).toBe(true);
  });
});
