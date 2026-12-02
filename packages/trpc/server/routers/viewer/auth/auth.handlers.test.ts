import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prisma: {
    user: { findUnique: vi.fn() },
    userPassword: { findUnique: vi.fn(), upsert: vi.fn() },
    secondaryEmail: { findUnique: vi.fn() },
  },
  passwordResetRequest: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendEmailVerificationByCode: vi.fn(),
  checkRateLimitAndThrowError: vi.fn(),
  verifyCodeUnAuthenticated: vi.fn(),
  shouldHideBrandingForEventType: vi.fn(),
  invalidateUserSessions: vi.fn(),
}));

vi.mock("@calcom/prisma", () => ({ default: mocks.prisma, prisma: mocks.prisma }));
vi.mock("@calcom/features/auth/lib/passwordResetRequest", () => ({
  passwordResetRequest: mocks.passwordResetRequest,
}));
vi.mock("@calcom/features/auth/lib/getServerSession", () => ({
  invalidateUserSessions: mocks.invalidateUserSessions,
}));
vi.mock("@calcom/features/auth/lib/verifyEmail", () => ({
  sendEmailVerification: mocks.sendEmailVerification,
  sendEmailVerificationByCode: mocks.sendEmailVerificationByCode,
}));
vi.mock("@calcom/lib/checkRateLimitAndThrowError", () => ({
  checkRateLimitAndThrowError: mocks.checkRateLimitAndThrowError,
}));
vi.mock("@calcom/features/auth/lib/verifyCodeUnAuthenticated", () => ({
  verifyCodeUnAuthenticated: mocks.verifyCodeUnAuthenticated,
}));
vi.mock("@calcom/features/eventtypes/di/EventTypeService.container", () => ({
  getEventTypeService: () => ({ shouldHideBrandingForEventType: mocks.shouldHideBrandingForEventType }),
}));

import { verifyPassword } from "@calcom/features/auth/lib/verifyPassword";
import { hashPassword } from "@calcom/lib/auth/hashPassword";
import { IdentityProvider } from "@calcom/prisma/enums";
import type { TrpcSessionUser } from "../../../types";
import { changePasswordHandler } from "./changePassword.handler";
import { createAccountPasswordHandler } from "./createAccountPassword.handler";
import { resendVerifyEmail } from "./resendVerifyEmail.handler";
import { sendVerifyEmailCode, sendVerifyEmailCodeHandler } from "./sendVerifyEmailCode.handler";
import { verifyCodeUnAuthenticatedHandler } from "./verifyCodeUnAuthenticated.handler";
import { verifyPasswordHandler } from "./verifyPassword.handler";

const OLD = "Old-password-1234";
const NEW = "New-password-5678";

function userWith(fields: Record<string, unknown> = {}) {
  return {
    id: 7,
    email: "user@example.com",
    username: "user",
    locale: "en",
    emailVerified: null,
    identityProvider: IdentityProvider.CAL,
    ...fields,
  } as unknown as NonNullable<TrpcSessionUser>;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("changePasswordHandler", () => {
  it("stores a hash of the new password for the signed-in user when the old one is right", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue({ hash: await hashPassword(OLD) });

    await changePasswordHandler({ ctx: { user: userWith() }, input: { oldPassword: OLD, newPassword: NEW } });

    expect(mocks.prisma.userPassword.findUnique).toHaveBeenCalledWith({ where: { userId: 7 } });
    const call = mocks.prisma.userPassword.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ userId: 7 });
    expect(call.create.userId).toBe(7);
    expect(call.update.hash).not.toBe(NEW);
    expect(await verifyPassword(NEW, call.update.hash)).toBe(true);
    expect(call.create.hash).toBe(call.update.hash);
  });

  it("ends every session of the account once the password is changed, and not before", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue({ hash: await hashPassword(OLD) });

    await expect(
      changePasswordHandler({ ctx: { user: userWith() }, input: { oldPassword: "wrong", newPassword: NEW } })
    ).rejects.toMatchObject({ message: "incorrect_password" });
    expect(mocks.invalidateUserSessions).not.toHaveBeenCalled();

    await changePasswordHandler({ ctx: { user: userWith() }, input: { oldPassword: OLD, newPassword: NEW } });
    expect(mocks.invalidateUserSessions).toHaveBeenCalledTimes(1);
    expect(mocks.invalidateUserSessions).toHaveBeenCalledWith(7);
  });

  it("refuses a wrong old password and stores nothing", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue({ hash: await hashPassword(OLD) });

    await expect(
      changePasswordHandler({ ctx: { user: userWith() }, input: { oldPassword: "wrong", newPassword: NEW } })
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "incorrect_password" });
    expect(mocks.prisma.userPassword.upsert).not.toHaveBeenCalled();
  });

  it("refuses a new password equal to the old one", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue({ hash: await hashPassword(OLD) });

    await expect(
      changePasswordHandler({ ctx: { user: userWith() }, input: { oldPassword: OLD, newPassword: OLD } })
    ).rejects.toMatchObject({ message: "new_password_matches_old_password" });
    expect(mocks.prisma.userPassword.upsert).not.toHaveBeenCalled();
  });

  it("refuses a new password that does not meet the rules", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue({ hash: await hashPassword(OLD) });

    await expect(
      changePasswordHandler({ ctx: { user: userWith() }, input: { oldPassword: OLD, newPassword: "short" } })
    ).rejects.toMatchObject({ message: "password_hint_min" });
    expect(mocks.prisma.userPassword.upsert).not.toHaveBeenCalled();
  });

  it("refuses when the account has no password", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue(null);

    await expect(
      changePasswordHandler({ ctx: { user: userWith() }, input: { oldPassword: OLD, newPassword: NEW } })
    ).rejects.toMatchObject({ code: "NOT_FOUND", message: "MISSING_PASSWORD" });
  });

  it("refuses an account of another identity provider that never set a password", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ password: null });

    await expect(
      changePasswordHandler({
        ctx: { user: userWith({ identityProvider: IdentityProvider.GOOGLE }) },
        input: { oldPassword: OLD, newPassword: NEW },
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN", message: "THIRD_PARTY_IDENTITY_PROVIDER_ENABLED" });
    expect(mocks.prisma.userPassword.upsert).not.toHaveBeenCalled();
  });
});

describe("verifyPasswordHandler", () => {
  it("accepts the right password", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue({ hash: await hashPassword(OLD) });

    await expect(
      verifyPasswordHandler({ ctx: { user: userWith() }, input: { passwordInput: OLD } })
    ).resolves.toBeUndefined();
    expect(mocks.prisma.userPassword.findUnique).toHaveBeenCalledWith({ where: { userId: 7 } });
  });

  it("refuses a wrong password", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue({ hash: await hashPassword(OLD) });

    await expect(
      verifyPasswordHandler({ ctx: { user: userWith() }, input: { passwordInput: "wrong" } })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("fails for an account without a password", async () => {
    mocks.prisma.userPassword.findUnique.mockResolvedValue(null);

    await expect(
      verifyPasswordHandler({ ctx: { user: userWith() }, input: { passwordInput: OLD } })
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });
});

describe("createAccountPasswordHandler", () => {
  it("is refused for an account that signs in with a password already", async () => {
    await expect(createAccountPasswordHandler({ ctx: { user: userWith() } })).rejects.toMatchObject({
      message: "cannot_create_account_password_cal_provider",
    });
    expect(mocks.passwordResetRequest).not.toHaveBeenCalled();
  });

  it("is refused when the account of another provider has a password", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ password: { hash: "some-hash" } });

    await expect(
      createAccountPasswordHandler({ ctx: { user: userWith({ identityProvider: IdentityProvider.GOOGLE }) } })
    ).rejects.toMatchObject({ message: "cannot_create_account_password_already_existing" });
    expect(mocks.passwordResetRequest).not.toHaveBeenCalled();
  });

  it("starts a password reset for an account of another provider without a password", async () => {
    mocks.prisma.user.findUnique.mockResolvedValue({ password: null });
    const user = userWith({ identityProvider: IdentityProvider.GOOGLE });

    await createAccountPasswordHandler({ ctx: { user } });

    expect(mocks.passwordResetRequest).toHaveBeenCalledWith(user);
  });
});

describe("resendVerifyEmail", () => {
  it("is rate limited per user and sends to the user's own address", async () => {
    mocks.sendEmailVerification.mockResolvedValue({ ok: true, skipped: false });

    await resendVerifyEmail({ ctx: { user: userWith(), req: undefined }, input: undefined });

    expect(mocks.checkRateLimitAndThrowError).toHaveBeenCalledWith({
      rateLimitingType: "core",
      identifier: "resendVerifyEmail:7",
    });
    expect(mocks.sendEmailVerification).toHaveBeenCalledWith(
      expect.objectContaining({ email: "user@example.com", secondaryEmailId: undefined })
    );
  });

  it("sends nothing when the limit is reached", async () => {
    mocks.checkRateLimitAndThrowError.mockRejectedValueOnce(new Error("rate limited"));

    await expect(
      resendVerifyEmail({ ctx: { user: userWith(), req: undefined }, input: undefined })
    ).rejects.toThrow("rate limited");
    expect(mocks.sendEmailVerification).not.toHaveBeenCalled();
  });

  it("skips an address that is verified", async () => {
    const result = await resendVerifyEmail({
      ctx: { user: userWith({ emailVerified: new Date() }), req: undefined },
      input: undefined,
    });

    expect(result).toEqual({ ok: true, skipped: true });
    expect(mocks.sendEmailVerification).not.toHaveBeenCalled();
  });

  it("refuses an address that is not one of the user's", async () => {
    mocks.prisma.secondaryEmail.findUnique.mockResolvedValue(null);

    await expect(
      resendVerifyEmail({
        ctx: { user: userWith(), req: undefined },
        input: { email: "someone-else@example.com" },
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Email not found" });
    expect(mocks.prisma.secondaryEmail.findUnique).toHaveBeenCalledWith({
      where: { email: "someone-else@example.com", userId: 7 },
    });
    expect(mocks.sendEmailVerification).not.toHaveBeenCalled();
  });

  it("sends to an unverified secondary address of the user", async () => {
    mocks.prisma.secondaryEmail.findUnique.mockResolvedValue({ id: 3, emailVerified: null });
    mocks.sendEmailVerification.mockResolvedValue({ ok: true, skipped: false });

    await resendVerifyEmail({
      ctx: { user: userWith({ emailVerified: new Date() }), req: undefined },
      input: { email: "second@example.com" },
    });

    expect(mocks.sendEmailVerification).toHaveBeenCalledWith(
      expect.objectContaining({ email: "second@example.com", secondaryEmailId: 3 })
    );
  });
});

describe("sendVerifyEmailCode", () => {
  const input = { email: "guest@example.com", username: "guest", language: "en", isVerifyingEmail: true };

  it("is rate limited by the given identifier before anything is sent", async () => {
    mocks.checkRateLimitAndThrowError.mockRejectedValueOnce(new Error("rate limited"));

    await expect(sendVerifyEmailCode({ input, identifier: "abc" })).rejects.toThrow("rate limited");
    expect(mocks.checkRateLimitAndThrowError).toHaveBeenCalledWith({
      rateLimitingType: "core",
      identifier: "sendVerifyEmailCode:abc",
    });
    expect(mocks.sendEmailVerificationByCode).not.toHaveBeenCalled();
  });

  it("also limits per recipient, whatever client address the request comes from", async () => {
    mocks.checkRateLimitAndThrowError.mockImplementation(async ({ identifier }: { identifier: string }) => {
      if (identifier.startsWith("sendVerifyEmailCode:recipient:")) throw new Error("recipient limited");
    });

    await expect(sendVerifyEmailCode({ input, identifier: "client-1" })).rejects.toThrow("recipient limited");
    await expect(
      sendVerifyEmailCode({
        input: { ...input, email: ` ${input.email.toUpperCase()} ` },
        identifier: "client-2",
      })
    ).rejects.toThrow("recipient limited");

    const recipientKeys = mocks.checkRateLimitAndThrowError.mock.calls
      .map(([call]) => call.identifier as string)
      .filter((identifier) => identifier.startsWith("sendVerifyEmailCode:recipient:"));
    expect(recipientKeys).toHaveLength(2);
    expect(recipientKeys[0]).toBe(recipientKeys[1]);
    expect(recipientKeys[0]).not.toContain(input.email);
    expect(mocks.sendEmailVerificationByCode).not.toHaveBeenCalled();
    mocks.checkRateLimitAndThrowError.mockReset();
  });

  it("limits by a hash of the address when there is no request, never by the address itself", async () => {
    await sendVerifyEmailCodeHandler({ input, req: undefined });

    const identifier = mocks.checkRateLimitAndThrowError.mock.calls[0][0].identifier as string;
    expect(identifier.startsWith("sendVerifyEmailCode:")).toBe(true);
    expect(identifier).not.toContain("guest@example.com");
  });

  it("asks the event type whether branding is hidden", async () => {
    mocks.shouldHideBrandingForEventType.mockResolvedValue(true);

    await sendVerifyEmailCode({ input: { ...input, eventTypeId: 5 }, identifier: "abc" });

    expect(mocks.shouldHideBrandingForEventType).toHaveBeenCalledWith(5);
    expect(mocks.sendEmailVerificationByCode).toHaveBeenCalledWith(
      expect.objectContaining({ email: "guest@example.com", hideBranding: true })
    );
  });
});

describe("verifyCodeUnAuthenticatedHandler", () => {
  it("returns the result for a right code", async () => {
    mocks.verifyCodeUnAuthenticated.mockResolvedValue(true);

    await expect(
      verifyCodeUnAuthenticatedHandler({ input: { email: "guest@example.com", code: "123456" } })
    ).resolves.toBe(true);
  });

  it("answers every failure with the same error, so the reason does not leak", async () => {
    mocks.verifyCodeUnAuthenticated.mockRejectedValue(new Error("rate limit exceeded for guest@example.com"));

    await expect(
      verifyCodeUnAuthenticatedHandler({ input: { email: "guest@example.com", code: "000000" } })
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: "invalid_code" });
  });
});
