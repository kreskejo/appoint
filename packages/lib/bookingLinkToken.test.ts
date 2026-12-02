import crypto from "node:crypto";
import { describe, expect, it } from "vitest";

import { createBookingLinkToken, getBookingLinkExpiry, readBookingLinkToken } from "./bookingLinkToken";
import { InvalidCiphertextError, symmetricEncrypt } from "./crypto";

const key = "12345678901234567890123456789012";
const now = Date.UTC(2026, 10, 1);
const inOneHour = new Date(now + 60 * 60 * 1000);

const token = (overrides: Partial<Parameters<typeof createBookingLinkToken>[0]> = {}) =>
  createBookingLinkToken({
    action: "accept",
    bookingUid: "booking-uid",
    userId: 7,
    expiresAt: inOneHour,
    key,
    ...overrides,
  });

describe("booking link token", () => {
  it("round-trips booking, user and platform client id", () => {
    expect(readBookingLinkToken({ token: token(), action: "accept", key, now })).toEqual({
      bookingUid: "booking-uid",
      userId: 7,
    });
    expect(
      readBookingLinkToken({ token: token({ platformClientId: "client-1" }), action: "accept", key, now })
    ).toEqual({ bookingUid: "booking-uid", userId: 7, platformClientId: "client-1" });
  });

  it("is bound to its action: the accept token does not reject and vice versa", () => {
    expect(() => readBookingLinkToken({ token: token(), action: "reject", key, now })).toThrow(
      InvalidCiphertextError
    );
    expect(() =>
      readBookingLinkToken({ token: token({ action: "reject" }), action: "accept", key, now })
    ).toThrow(InvalidCiphertextError);
  });

  it("expires", () => {
    const afterExpiry = inOneHour.getTime() + 1000;
    expect(() => readBookingLinkToken({ token: token(), action: "accept", key, now: afterExpiry })).toThrow(
      InvalidCiphertextError
    );
  });

  it("refuses a token in the old unauthenticated format (the forgeable one)", () => {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes256", Buffer.from(key, "latin1"), iv);
    const payload = JSON.stringify({ bookingUid: "booking-uid", userId: 7 });
    const legacy = `${iv.toString("hex")}:${cipher.update(payload, "utf8", "hex") + cipher.final("hex")}`;

    expect(() => readBookingLinkToken({ token: legacy, action: "accept", key, now })).toThrow(
      InvalidCiphertextError
    );
  });

  it("refuses an authenticated value that was not made as a booking link", () => {
    const other = symmetricEncrypt(JSON.stringify({ bookingUid: "booking-uid", userId: 7, exp: 9e9 }), key);

    expect(() => readBookingLinkToken({ token: other, action: "accept", key, now })).toThrow(
      InvalidCiphertextError
    );
  });

  it("refuses payloads without expiry or with wrong types", () => {
    const seal = (payload: unknown) => symmetricEncrypt(JSON.stringify(payload), key, "booking-link:accept");

    for (const payload of [
      { bookingUid: "booking-uid", userId: 7 },
      { bookingUid: "booking-uid", userId: "7", exp: 9e9 },
      { bookingUid: 1, userId: 7, exp: 9e9 },
      { bookingUid: "booking-uid", userId: 7, exp: 9e9, platformClientId: { $ne: null } },
      "text",
      null,
    ]) {
      expect(() => readBookingLinkToken({ token: seal(payload), action: "accept", key, now })).toThrow(
        InvalidCiphertextError
      );
    }
  });

  it("does not carry platform URLs", () => {
    const sealed = createBookingLinkToken({
      action: "accept",
      bookingUid: "booking-uid",
      userId: 7,
      expiresAt: inOneHour,
      platformClientId: "client-1",
      key,
      // what the e-mail template used to put into the token
      ...({ platformRescheduleUrl: "https://attacker.example/r" } as object),
    });

    expect(readBookingLinkToken({ token: sealed, action: "accept", key, now })).toEqual({
      bookingUid: "booking-uid",
      userId: 7,
      platformClientId: "client-1",
    });
  });

  it("is valid until the event ends and at least a week", () => {
    const week = 7 * 24 * 60 * 60 * 1000;
    expect(getBookingLinkExpiry(new Date(now + 3600_000), now).getTime()).toBe(now + week);
    expect(getBookingLinkExpiry(new Date(now + 30 * 24 * 3600_000).toISOString(), now).getTime()).toBe(
      now + 30 * 24 * 3600_000
    );
    expect(getBookingLinkExpiry(undefined, now).getTime()).toBe(now + week);
    expect(getBookingLinkExpiry("not a date", now).getTime()).toBe(now + week);
  });
});
