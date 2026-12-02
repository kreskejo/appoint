import process from "node:process";
import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { getRegularBookingService } from "@calcom/features/bookings/di/RegularBookingService.container";
import {
  addBookingProof,
  BOOKING_PROOF_COOKIE,
  BOOKING_PROOF_MAX_AGE_SECONDS,
  readProvenBookingUids,
} from "@calcom/features/bookings/lib/handleNewBooking/bookingProof";
import { stripInternalBookingFields } from "@calcom/features/bookings/lib/handleNewBooking/stripInternalBookingFields";
import { BotDetectionService } from "@calcom/features/bot-detection";
import { EventTypeRepository } from "@calcom/features/eventtypes/repositories/eventTypeRepository";
import { FeaturesRepository } from "@calcom/features/flags/features.repository";
import { checkRateLimitAndThrowError } from "@calcom/lib/checkRateLimitAndThrowError";
import getIP from "@calcom/lib/getIP";
import { checkCfTurnstileToken } from "@calcom/lib/server/checkCfTurnstileToken";
import { defaultResponder } from "@calcom/lib/server/defaultResponder";
import { piiHasher } from "@calcom/lib/server/PiiHasher";
import type { TraceContext } from "@calcom/lib/tracing";
import { prisma } from "@calcom/prisma";
import { CreationSource } from "@calcom/prisma/enums";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { stringifySetCookie } from "cookie";
import type { NextApiRequest, NextApiResponse } from "next";

async function handler(
  req: NextApiRequest & { userId?: number; traceContext: TraceContext },
  res: NextApiResponse
) {
  const userIp = getIP(req);

  if (process.env.NEXT_PUBLIC_CLOUDFLARE_USE_TURNSTILE_IN_BOOKER === "1") {
    await checkCfTurnstileToken({
      token: req.body["cfToken"] as string,
      remoteIp: userIp,
    });
  }

  // Check for bot detection using feature flag
  const featuresRepository = new FeaturesRepository(prisma);
  const eventTypeRepository = new EventTypeRepository(prisma);
  const botDetectionService = new BotDetectionService(featuresRepository, eventTypeRepository);

  await botDetectionService.checkBotDetection({
    eventTypeId: req.body.eventTypeId,
    headers: req.headers,
  });

  await checkRateLimitAndThrowError({
    rateLimitingType: "core",
    identifier: `createBooking:${piiHasher.hash(userIp)}`,
  });

  const session = await getServerSession({ req });
  /* To mimic API behavior and comply with types */
  req.body = {
    ...stripInternalBookingFields(req.body),
    creationSource: CreationSource.WEBAPP,
  };

  const regularBookingService = getRegularBookingService();
  const booking = await regularBookingService.createBooking({
    bookingData: req.body,
    bookingMeta: {
      userId: session?.user?.id || -1,
      hostname: req.headers.host || "",
      forcedSlug: req.headers["x-cal-force-slug"] as string | undefined,
      traceContext: req.traceContext,
      provenBookingUids: readProvenBookingUids(req.cookies[BOOKING_PROOF_COOKIE]),
    },
  });

  // Remember in this browser that it created the booking, so that the same request sent again is answered
  // with the booking instead of a refusal. Same cookie attributes as the slot reservation cookie: the
  // booking page may run in an iframe on another site.
  const proof = booking.uid ? addBookingProof(req.cookies[BOOKING_PROOF_COOKIE], booking.uid) : null;
  if (proof) {
    const useSecureCookies = WEBAPP_URL.startsWith("https://");
    res.appendHeader(
      "Set-Cookie",
      stringifySetCookie({
        name: BOOKING_PROOF_COOKIE,
        value: proof,
        path: "/",
        httpOnly: true,
        maxAge: BOOKING_PROOF_MAX_AGE_SECONDS,
        sameSite: useSecureCookies ? "none" : "lax",
        secure: useSecureCookies,
      })
    );
  }

  return booking;
}

export default defaultResponder(handler, "/api/book/event");
