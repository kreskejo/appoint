import { createHash, randomBytes } from "node:crypto";
import process from "node:process";
import dayjs from "@calcom/dayjs";
import { getTranslation } from "@calcom/i18n/server";
import prisma from "@calcom/prisma";
import type { User } from "@calcom/prisma/client";

export const PASSWORD_RESET_EXPIRY_HOURS = 6;

const RECENT_MAX_ATTEMPTS = 3;
const RECENT_PERIOD_IN_MINUTES = 5;

/**
 * The secret of a reset link. The row id is a cuid, which is built from the time, a counter and
 * `Math.random()` and can be predicted, so it must never be what the link carries.
 */
const generatePasswordResetToken = () => randomBytes(32).toString("hex");

/** Only this hash is stored: a database dump or a log of the table does not contain usable links. */
export const hashPasswordResetToken = (token: string) =>
  createHash("sha256").update(token, "utf8").digest("hex");

/**
 * Creates a reset request, invalidates every earlier one for the address and returns the link to mail.
 * The token only exists in the returned link.
 */
export const createPasswordReset = async (email: string): Promise<string> => {
  const expiry = dayjs().add(PASSWORD_RESET_EXPIRY_HOURS, "hours").toDate();

  await prisma.resetPasswordRequest.updateMany({
    where: {
      email,
      expires: {
        gt: new Date(),
      },
    },
    data: {
      expires: new Date(),
    },
  });

  const token = generatePasswordResetToken();

  await prisma.resetPasswordRequest.create({
    data: {
      email,
      expires: expiry,
      tokenHash: hashPasswordResetToken(token),
    },
  });

  return `${process.env.NEXT_PUBLIC_WEBAPP_URL}/auth/forgot-password/${token}`;
};

/**
 * Looks a reset request up by the token from the link. Requests without a stored hash (created before
 * links carried a token) never match.
 */
export const findValidPasswordResetRequest = async (token: unknown) => {
  if (typeof token !== "string" || token.length < 32 || token.length > 256) return null;

  return await prisma.resetPasswordRequest.findFirst({
    where: {
      tokenHash: hashPasswordResetToken(token),
      expires: {
        gt: new Date(),
      },
    },
    select: {
      id: true,
      email: true,
    },
  });
};

const guardAgainstTooManyPasswordResets = async (email: string) => {
  const recentPasswordRequestsCount = await prisma.resetPasswordRequest.count({
    where: {
      email,
      createdAt: {
        gt: dayjs().subtract(RECENT_PERIOD_IN_MINUTES, "minutes").toDate(),
      },
    },
  });
  if (recentPasswordRequestsCount >= RECENT_MAX_ATTEMPTS) {
    throw new Error("Too many password reset attempts. Please try again later.");
  }
};
const passwordResetRequest = async (user: Pick<User, "email" | "name" | "locale">) => {
  const { email } = user;
  const t = await getTranslation(user.locale ?? "en", "common");
  await guardAgainstTooManyPasswordResets(email);
  const resetLink = await createPasswordReset(email);
  const { sendPasswordResetEmail } = await import("@calcom/emails/auth-email-service");

  // send email in user language
  await sendPasswordResetEmail({
    language: t,
    user,
    resetLink,
  });
};

export { passwordResetRequest };
