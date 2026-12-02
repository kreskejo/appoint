import process from "node:process";
import { readBookingLinkToken } from "@calcom/lib/bookingLinkToken";
import { checkRateLimitAndThrowError } from "@calcom/lib/checkRateLimitAndThrowError";
import { WEBAPP_URL } from "@calcom/lib/constants";
import getIP from "@calcom/lib/getIP";
import { piiHasher } from "@calcom/lib/server/PiiHasher";
import { distributedTracing } from "@calcom/lib/tracing/factory";
import prisma from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";
import { confirmHandler } from "@calcom/trpc/server/routers/viewer/bookings/confirm.handler";
import { TRPCError } from "@trpc/server";
import { defaultResponderForAppDir } from "app/api/defaultResponderForAppDir";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

enum DirectAction {
  ACCEPT = "accept",
  REJECT = "reject",
}

function findUser(userId: number) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      uuid: true,
      email: true,
      username: true,
      role: true,
      destinationCalendar: true,
    },
  });
}

const querySchema = z.object({
  action: z.nativeEnum(DirectAction),
  token: z.string().min(1).max(4096),
  reason: z.string().max(2000).optional(),
});

/**
 * One answer for every link that cannot be used: malformed, forged, made for the other action, in the
 * old unauthenticated format, expired, or naming a booking or user that does not exist. The caller
 * must not learn which of these it was (the old format answered differently for bad padding, which
 * made the route a decryption oracle for CALENDSO_ENCRYPTION_KEY).
 */
function invalidLinkResponse() {
  return NextResponse.json({ message: "This link is invalid or has expired." }, { status: 400 });
}

async function handler(request: NextRequest) {
  await checkRateLimitAndThrowError({
    rateLimitingType: "core",
    identifier: `api:link:${piiHasher.hash(getIP(request))}`,
  });

  const searchParams = request.nextUrl.searchParams;

  const query = querySchema.safeParse(Object.fromEntries(searchParams.entries()));
  if (!query.success) return invalidLinkResponse();
  const { action, token, reason } = query.data;

  let tokenData: ReturnType<typeof readBookingLinkToken>;
  try {
    tokenData = readBookingLinkToken({
      token,
      action: action === DirectAction.ACCEPT ? "accept" : "reject",
      key: process.env.CALENDSO_ENCRYPTION_KEY || "",
    });
  } catch {
    return invalidLinkResponse();
  }
  const { bookingUid, userId, platformClientId } = tokenData;

  let booking: Awaited<ReturnType<typeof prisma.booking.findUniqueOrThrow>>;
  let user: Awaited<ReturnType<typeof findUser>>;
  try {
    booking = await prisma.booking.findUniqueOrThrow({
      where: { uid: bookingUid },
    });
    user = await findUser(userId);
  } catch {
    return invalidLinkResponse();
  }

  // The link answers a request once. Afterwards it only leads to the booking.
  if (booking.status !== BookingStatus.PENDING) {
    return NextResponse.redirect(new URL(`/booking/${bookingUid}`, WEBAPP_URL));
  }

  // The links in the confirmation mails of a platform booking come from the OAuth client's record.
  const platformClient = platformClientId
    ? await prisma.platformOAuthClient.findUnique({
        where: { id: platformClientId },
        select: {
          id: true,
          bookingRedirectUri: true,
          bookingCancelRedirectUri: true,
          bookingRescheduleRedirectUri: true,
        },
      })
    : null;

  try {
    await confirmHandler({
      ctx: {
        user: {
          id: user.id,
          uuid: user.uuid,
          email: user.email,
          username: user.username ?? "",
          role: user.role,
          destinationCalendar: user.destinationCalendar ?? null,
        },
        traceContext: distributedTracing.createTrace("confirm_booking_magic_link"),
      },
      input: {
        bookingId: booking.id,
        recurringEventId: booking.recurringEventId || undefined,
        confirmed: action === DirectAction.ACCEPT,
        reason,
        emailsEnabled: true,
        platformClientParams: platformClient
          ? {
              platformClientId: platformClient.id,
              platformRescheduleUrl: platformClient.bookingRescheduleRedirectUri ?? undefined,
              platformCancelUrl: platformClient.bookingCancelRedirectUri ?? undefined,
              platformBookingUrl: platformClient.bookingRedirectUri ?? undefined,
            }
          : undefined,
      },
    });
  } catch (e) {
    let message = "Error confirming booking";
    if (e instanceof TRPCError) message = (e as TRPCError).message;
    return NextResponse.redirect(
      new URL(`/booking/${bookingUid}?error=${encodeURIComponent(message)}`, WEBAPP_URL)
    );
  }

  return NextResponse.redirect(new URL(`/booking/${bookingUid}`, WEBAPP_URL));
}

export const GET = defaultResponderForAppDir(handler);
