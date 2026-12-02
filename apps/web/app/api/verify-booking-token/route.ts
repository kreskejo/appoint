import { checkRateLimitAndThrowError } from "@calcom/lib/checkRateLimitAndThrowError";
import { WEBAPP_URL } from "@calcom/lib/constants";
import getIP from "@calcom/lib/getIP";
import { piiHasher } from "@calcom/lib/server/PiiHasher";
import { distributedTracing } from "@calcom/lib/tracing/factory";
import prisma from "@calcom/prisma";
import { confirmHandler } from "@calcom/trpc/server/routers/viewer/bookings/confirm.handler";
import { TRPCError } from "@trpc/server";
import { defaultResponderForAppDir } from "app/api/defaultResponderForAppDir";
import { parseRequestData } from "app/api/parseRequestData";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";

enum DirectAction {
  ACCEPT = "accept",
  REJECT = "reject",
}

const querySchema = z.object({
  action: z.nativeEnum(DirectAction),
  token: z.string(),
  bookingUid: z.string(),
  userId: z.string(),
});

/** The token is a random UUID; the limit keeps the route from being used to try tokens at volume. */
async function limitByClientAddress(request: NextRequest) {
  await checkRateLimitAndThrowError({
    rateLimitingType: "core",
    identifier: `api:verify-booking-token:${piiHasher.hash(getIP(request))}`,
  });
}

async function getHandler(request: NextRequest) {
  await limitByClientAddress(request);
  const queryParams = Object.fromEntries(request.nextUrl.searchParams.entries());

  try {
    const { action, token, bookingUid, userId } = querySchema.parse(queryParams);

    if (action === DirectAction.REJECT) {
      // Rejections should use POST method
      return NextResponse.redirect(
        new URL(
          `/booking/${bookingUid}?error=${encodeURIComponent("Rejection requires POST method")}`,
          WEBAPP_URL
        )
      );
    }

    return await handleBookingAction(action, token, bookingUid, userId, request, undefined);
  } catch {
    const bookingUid = queryParams.bookingUid || "";
    return NextResponse.redirect(
      new URL(`/booking/${bookingUid}?error=${encodeURIComponent("Error confirming booking")}`, WEBAPP_URL)
    );
  }
}

async function postHandler(request: NextRequest) {
  await limitByClientAddress(request);
  const queryParams = Object.fromEntries(request.nextUrl.searchParams.entries());

  try {
    const { action, token, bookingUid, userId } = querySchema.parse(queryParams);
    const body = await parseRequestData(request).catch(() => ({}));
    const { reason } = z.object({ reason: z.string().optional() }).parse(body || {});

    return await handleBookingAction(action, token, bookingUid, userId, request, reason);
  } catch {
    const bookingUid = queryParams.bookingUid || "";
    return NextResponse.redirect(
      new URL(`/booking/${bookingUid}?error=${encodeURIComponent("Error confirming booking")}`, WEBAPP_URL),
      { status: 303 }
    );
  }
}

function getActingHostId({
  requestedUserId,
  booking,
}: {
  requestedUserId: number;
  booking: {
    userId: number | null;
    eventType: {
      userId: number | null;
      users: { id: number }[];
      hosts: { userId: number }[];
    } | null;
  };
}): number | null {
  const hostIds = new Set<number>();
  if (booking.userId) hostIds.add(booking.userId);
  if (booking.eventType?.userId) hostIds.add(booking.eventType.userId);
  for (const user of booking.eventType?.users ?? []) hostIds.add(user.id);
  for (const host of booking.eventType?.hosts ?? []) hostIds.add(host.userId);

  if (Number.isInteger(requestedUserId) && hostIds.has(requestedUserId)) return requestedUserId;
  return null;
}

async function handleBookingAction(
  action: DirectAction,
  token: string,
  bookingUid: string,
  userId: string,
  _request: NextRequest,
  reason?: string
) {
  const booking = await prisma.booking.findUnique({
    where: { oneTimePassword: token },
    select: {
      id: true,
      uid: true,
      userId: true,
      paid: true,
      recurringEventId: true,
      payment: { select: { success: true } },
      eventType: {
        select: {
          userId: true,
          users: { select: { id: true } },
          hosts: { select: { userId: true } },
        },
      },
    },
  });

  const errorRedirect = (message: string, uid: string) =>
    NextResponse.redirect(new URL(`/booking/${uid}?error=${encodeURIComponent(message)}`, WEBAPP_URL), {
      status: 303,
    });

  // The token belongs to exactly one booking; a token paired with another booking's uid is refused.
  if (!booking || booking.uid !== bookingUid) {
    return errorRedirect("Error confirming booking", bookingUid);
  }

  // The acting user is not taken on trust from the query string: it has to be the organizer of this booking
  // or a host of its event type - the people the token is mailed to.
  const actingUserId = getActingHostId({ requestedUserId: Number(userId), booking });
  if (!actingUserId) {
    return errorRedirect("Error confirming booking", booking.uid);
  }

  // A booking that still waits for its payment is not confirmed through the mail link.
  const hasOutstandingPayment =
    !booking.paid && booking.payment.length > 0 && !booking.payment.some((payment) => payment.success);
  if (action === DirectAction.ACCEPT && hasOutstandingPayment) {
    return errorRedirect("This booking has not been paid yet", booking.uid);
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: actingUserId },
    select: {
      id: true,
      uuid: true,
      email: true,
      username: true,
      role: true,
      destinationCalendar: true,
    },
  });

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
        traceContext: distributedTracing.createTrace("confirm_booking_verify_token"),
      },
      input: {
        bookingId: booking.id,
        recurringEventId: booking.recurringEventId || undefined,
        confirmed: action === DirectAction.ACCEPT,
        /** Ignored reason input unless we're rejecting */
        reason: action === DirectAction.REJECT ? reason : undefined,
        emailsEnabled: true,
      },
    });
  } catch (e) {
    let message = "Error confirming booking";
    if (e instanceof TRPCError) message = (e as TRPCError).message;
    return NextResponse.redirect(
      new URL(`/booking/${booking.uid}?error=${encodeURIComponent(message)}`, WEBAPP_URL),
      { status: 303 }
    );
  }

  await prisma.booking.update({
    where: { id: booking.id },
    data: { oneTimePassword: null },
  });

  return NextResponse.redirect(new URL(`/booking/${booking.uid}`, WEBAPP_URL), { status: 303 });
}

export const GET = defaultResponderForAppDir(getHandler);
export const POST = defaultResponderForAppDir(postHandler);
