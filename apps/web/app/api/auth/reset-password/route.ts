import { defaultResponderForAppDir } from "app/api/defaultResponderForAppDir";
import { parseRequestData } from "app/api/parseRequestData";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

import { clearSessionCache } from "@calcom/features/auth/lib/getServerSession";
import { findValidPasswordResetRequest } from "@calcom/features/auth/lib/passwordResetRequest";
import { validPassword } from "@calcom/features/auth/lib/validPassword";
import { hashPassword } from "@calcom/lib/auth/hashPassword";
import { checkRateLimitAndThrowError } from "@calcom/lib/checkRateLimitAndThrowError";
import getIP from "@calcom/lib/getIP";
import { piiHasher } from "@calcom/lib/server/PiiHasher";
import prisma from "@calcom/prisma";
import { IdentityProvider } from "@calcom/prisma/enums";

const passwordResetRequestSchema = z.object({
  csrfToken: z.string(),
  password: z.string().refine(validPassword, {
    message: "Password does not meet the requirements",
  }),
  requestId: z.string(), // format doesn't matter.
});

async function handler(req: NextRequest) {
  const body = await parseRequestData(req);
  const {
    password: rawPassword,
    requestId: rawRequestId,
    csrfToken: submittedToken,
  } = passwordResetRequestSchema.parse(body);
  const cookieStore = await cookies();

  const cookieToken = cookieStore.get("calcom.csrf_token")?.value;

  if (submittedToken !== cookieToken) {
    return NextResponse.json({ error: "Invalid CSRF token" }, { status: 403 });
  }

  // token verified, delete the cookie / a resubmit on failure requires a new csrf token.
  cookieStore.delete("calcom.csrf_token");

  const remoteIp = getIP(req);
  await checkRateLimitAndThrowError({
    rateLimitingType: "core",
    identifier: `api:reset-password:${piiHasher.hash(remoteIp)}`,
  });

  // `requestId` is the random token from the reset link. Only its SHA-256 is stored, the row id is not
  // a credential.
  const maybeRequest = await findValidPasswordResetRequest(rawRequestId);
  if (!maybeRequest) {
    return NextResponse.json({ message: "Password reset request not found or expired." }, { status: 404 });
  }

  // Single use: only the request that expires the row may go on, also when two arrive at once.
  const claimed = await prisma.resetPasswordRequest.updateMany({
    where: { id: maybeRequest.id, expires: { gt: new Date() } },
    data: { expires: new Date() },
  });
  if (claimed.count !== 1) {
    return NextResponse.json({ message: "Password reset request not found or expired." }, { status: 404 });
  }

  const hashedPassword = await hashPassword(rawPassword);
  // this can fail if a password request has been made for an email that has since changed or-
  // never existed within Cal. In this case we do not want to disclose the email's existence.
  // instead, we just return 404
  try {
    await prisma.user.update({
      where: {
        email: maybeRequest.email,
      },
      data: {
        password: {
          upsert: {
            create: { hash: hashedPassword },
            update: { hash: hashedPassword },
          },
        },
        emailVerified: new Date(),
        identityProvider: IdentityProvider.CAL,
        identityProviderId: null,
        // Whoever held a session before the reset (possibly the reason for it) is signed out.
        sessionsInvalidatedAt: new Date(),
      },
    });
  } catch (e) {
    return NextResponse.json({}, { status: 404 });
  }

  clearSessionCache();

  // Any other open request for the address is void as well.
  await prisma.resetPasswordRequest.updateMany({
    where: { email: maybeRequest.email, expires: { gt: new Date() } },
    data: { expires: new Date() },
  });

  return NextResponse.json({ message: "Password reset." }, { status: 201 });
}

export const POST = defaultResponderForAppDir(handler);
