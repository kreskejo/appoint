import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ create: vi.fn(), sendLink: vi.fn() }));

vi.mock("@calcom/emails/auth-email-service", () => ({
  sendChangeOfEmailVerificationLink: mocks.sendLink,
  sendEmailVerificationCode: vi.fn(),
  sendEmailVerificationLink: vi.fn(),
}));
vi.mock("@calcom/features/flags/features.repository", () => ({
  FeaturesRepository: class {
    checkIfFeatureIsEnabledGlobally() {
      return Promise.resolve(true);
    }
  },
}));
vi.mock("@calcom/features/watchlist/lib/telemetry", () => ({ sentrySpan: {} }));
vi.mock("@calcom/features/watchlist/operations/check-if-email-in-watchlist.controller", () => ({
  checkIfEmailIsBlockedInWatchlistController: vi.fn(async () => false),
}));
vi.mock("@calcom/lib/checkRateLimitAndThrowError", () => ({ checkRateLimitAndThrowError: vi.fn() }));
vi.mock("@calcom/i18n/server", () => ({ getTranslation: vi.fn(async () => (key: string) => key) }));
vi.mock("@calcom/prisma", () => {
  const prisma = { verificationToken: { create: mocks.create } };
  return { default: prisma, prisma };
});

import {
  emailChangeTokenIdentifier,
  parseEmailChangeTokenIdentifier,
  sendChangeOfEmailVerification,
} from "./verifyEmail";

describe("token for a change of the primary address", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("is stored bound to the old and the new address, not under the old address alone", async () => {
    await sendChangeOfEmailVerification({
      user: { username: "u", emailFrom: "old@example.com", emailTo: "New@Example.com" },
    });

    const { identifier, token } = mocks.create.mock.calls[0][0].data;
    expect(identifier).not.toBe("old@example.com");
    expect(parseEmailChangeTokenIdentifier(identifier)).toEqual({
      emailFrom: "old@example.com",
      emailTo: "new@example.com",
    });
    expect(mocks.sendLink.mock.calls[0][0].verificationEmailLink).toContain(token);
  });

  it("cannot be confused with the identifier of any other token (a plain address)", () => {
    for (const identifier of [
      "old@example.com",
      "email-change:",
      "email-change:{}",
      'email-change:["a"]',
      "",
    ]) {
      expect(parseEmailChangeTokenIdentifier(identifier)).toBeNull();
    }
    expect(
      parseEmailChangeTokenIdentifier(
        emailChangeTokenIdentifier({ emailFrom: 'a"b@x.test', emailTo: "c@x.test" })
      )
    ).toEqual({ emailFrom: 'a"b@x.test', emailTo: "c@x.test" });
  });
});
