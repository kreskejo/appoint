import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "12345678901234567890123456789012";

const mocks = vi.hoisted(() => ({
  confirmHandler: vi.fn(),
  bookingFind: vi.fn(),
  userFind: vi.fn(),
  clientFind: vi.fn(),
}));

vi.mock("app/api/defaultResponderForAppDir", () => ({
  defaultResponderForAppDir: (handler: (req: NextRequest) => Promise<Response>) => (req: NextRequest) =>
    handler(req),
}));
vi.mock("@calcom/prisma", () => {
  const prisma = {
    booking: { findUniqueOrThrow: mocks.bookingFind },
    user: { findUniqueOrThrow: mocks.userFind },
    platformOAuthClient: { findUnique: mocks.clientFind },
  };
  return { default: prisma, prisma };
});
vi.mock("@calcom/trpc/server/routers/viewer/bookings/confirm.handler", () => ({
  confirmHandler: mocks.confirmHandler,
}));
vi.mock("@calcom/lib/tracing/factory", () => ({
  distributedTracing: { createTrace: vi.fn().mockReturnValue({}) },
}));

import { createBookingLinkToken } from "@calcom/lib/bookingLinkToken";
import { GET } from "../route";

const get = async (params: Record<string, string>) => {
  const url = new URL("http://app.cal.local:3000/api/link");
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  const req = { nextUrl: url, headers: new Headers({ "x-forwarded-for": "198.51.100.7" }) };
  const res = await (GET as unknown as (req: unknown) => Promise<Response>)(req);
  return { status: res.status, location: res.headers.get("location"), body: await res.text() };
};

const tokenFor = (overrides: Partial<Parameters<typeof createBookingLinkToken>[0]> = {}) =>
  createBookingLinkToken({
    action: "accept",
    bookingUid: "booking-uid",
    userId: 4,
    expiresAt: new Date(Date.now() + 3600_000),
    key: KEY,
    ...overrides,
  });

/** A token as the old e-mail template made it: AES-256-CBC, no integrity protection. */
const legacyToken = (payload: unknown) => {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes256", Buffer.from(KEY, "latin1"), iv);
  return `${iv.toString("hex")}:${cipher.update(JSON.stringify(payload), "utf8", "hex") + cipher.final("hex")}`;
};

describe("GET /api/link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CALENDSO_ENCRYPTION_KEY", KEY);
    mocks.bookingFind.mockResolvedValue({
      id: 1,
      uid: "booking-uid",
      recurringEventId: null,
      status: "PENDING",
    });
    mocks.userFind.mockResolvedValue({
      id: 4,
      uuid: "uuid",
      email: "host@example.com",
      username: "host",
      role: "USER",
      destinationCalendar: null,
    });
  });

  it("confirms with a token from the e-mail", async () => {
    const res = await get({ action: "accept", token: tokenFor() });

    expect(res.status).toBe(307);
    expect(res.location).toBe("http://app.cal.local:3000/booking/booking-uid");
    expect(mocks.confirmHandler).toHaveBeenCalledWith(
      expect.objectContaining({ input: expect.objectContaining({ bookingId: 1, confirmed: true }) })
    );
  });

  it("answers bad padding, valid padding, garbage, a forged legacy token and an expired token identically", async () => {
    const zeroBlock = "0".repeat(32);
    const valid = tokenFor();
    const tampered = `${valid.slice(0, -1)}${valid.endsWith("0") ? "1" : "0"}`;
    const tokens = [
      `${zeroBlock}:${zeroBlock}`,
      legacyToken("not json but valid padding"),
      legacyToken({ bookingUid: "booking-uid", userId: 4 }),
      "garbage",
      "v2:00:00:00",
      tokenFor({ expiresAt: new Date(Date.now() - 1000) }),
      tokenFor({ action: "reject" }),
      tampered,
    ];

    const answers = [];
    for (const token of tokens) answers.push(await get({ action: "accept", token }));
    answers.push(await get({ action: "accept" }));
    answers.push(await get({ action: "accept", email: "a@example.com", bookingUid: "x", oldToken: "y" }));

    for (const answer of answers) {
      expect(answer.status).toBe(400);
      expect(answer.body).toBe(answers[0].body);
      expect(answer.body).not.toMatch(/decrypt|routines|Unexpected/i);
    }
    expect(mocks.confirmHandler).not.toHaveBeenCalled();
    expect(mocks.bookingFind).not.toHaveBeenCalled();
  });

  it("gives the same answer when booking or user of a valid token no longer exist", async () => {
    const invalid = await get({ action: "accept", token: "garbage" });
    mocks.bookingFind.mockRejectedValueOnce(new Error("No Booking found"));

    const res = await get({ action: "accept", token: tokenFor() });

    expect(res.status).toBe(400);
    expect(res.body).toBe(invalid.body);
  });

  it("acts only on a pending booking: a used link cannot flip the decision", async () => {
    mocks.bookingFind.mockResolvedValue({
      id: 1,
      uid: "booking-uid",
      recurringEventId: null,
      status: "REJECTED",
    });

    const res = await get({ action: "accept", token: tokenFor() });

    expect(res.location).toBe("http://app.cal.local:3000/booking/booking-uid");
    expect(mocks.confirmHandler).not.toHaveBeenCalled();
  });

  it("takes the platform URLs from the OAuth client's record, never from the request or the token", async () => {
    mocks.clientFind.mockResolvedValue({
      id: "client-1",
      bookingRedirectUri: "https://platform.example/b",
      bookingCancelRedirectUri: "https://platform.example/c",
      bookingRescheduleRedirectUri: null,
    });

    await get({
      action: "accept",
      token: tokenFor({ platformClientId: "client-1" }),
      platformRescheduleUrl: "https://attacker.example/r",
    });

    expect(mocks.clientFind).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "client-1" } }));
    expect(mocks.confirmHandler.mock.calls[0][0].input.platformClientParams).toEqual({
      platformClientId: "client-1",
      platformRescheduleUrl: undefined,
      platformCancelUrl: "https://platform.example/c",
      platformBookingUrl: "https://platform.example/b",
    });
  });

  it("passes no platform parameters for an unknown client id", async () => {
    mocks.clientFind.mockResolvedValue(null);

    await get({ action: "accept", token: tokenFor({ platformClientId: "gone" }) });

    expect(mocks.confirmHandler.mock.calls[0][0].input.platformClientParams).toBeUndefined();
  });
});
