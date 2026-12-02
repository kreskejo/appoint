import type { NextApiRequest, NextApiResponse } from "next";
import z from "zod";

import { findPaymentCredentials } from "@calcom/app-store/paypal/api/webhook";
import Paypal from "@calcom/app-store/paypal/lib/Paypal";
import { handlePaymentSuccess } from "@calcom/app-store/_utils/payments/handlePaymentSuccess";
import { HttpError as HttpCode } from "@calcom/lib/http-error";
import { distributedTracing } from "@calcom/lib/tracing/factory";
import prisma from "@calcom/prisma";

import appConfig from "../config.json";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    // Look if it's get
    if (req.method !== "GET") {
      throw new Error("Invalid method");
    }

    // Look if bookingUid it's provided in query params using zod
    const parseRequest = captureRequestSchema.safeParse(req.query);
    if (!parseRequest.success) {
      throw new Error("Request is malformed");
    }

    // Get bookingUid and token from query params
    const { bookingUid, token } = parseRequest.data;

    // Get booking credentials
    const booking = await prisma.booking.findUnique({
      where: {
        uid: bookingUid,
      },
      select: {
        id: true,
        userId: true,
      },
    });

    if (!booking) {
      throw new Error("Booking not found");
    }

    // The order has to be the one that was created for this booking
    const payment = await prisma.payment.findFirst({
      where: { externalId: token, bookingId: booking.id, appId: appConfig.slug },
      select: { id: true, success: true },
    });
    if (!payment) {
      throw new Error("Payment not found");
    }
    if (payment.success) {
      res.redirect(`/booking/${encodeURIComponent(bookingUid)}?paypalPaymentStatus=success`);
      return;
    }

    const credentials = await findPaymentCredentials(booking?.id);

    if (!credentials) {
      throw new Error("Credentials not found");
    }

    // Get paypal instance
    const paypalClient = new Paypal(credentials);

    // Capture the payment. PayPal answers this server-to-server call, so a COMPLETED capture is proof
    // of payment; an order that was captured before (webhook) is asked for its state instead.
    const captured =
      (await paypalClient.captureOrder(token).catch(() => false)) || (await paypalClient.isOrderCompleted(token));

    if (!captured) {
      res.redirect(`/booking/${encodeURIComponent(bookingUid)}?paypalPaymentStatus=failed`);
      return;
    }

    // Same path as every other payment app: sets paid, confirms or leaves the booking pending when
    // the event requires confirmation, creates the calendar event, sends mails and webhooks.
    try {
      await handlePaymentSuccess({
        paymentId: payment.id,
        bookingId: booking.id,
        appSlug: appConfig.slug,
        traceContext: distributedTracing.createTrace("paypal_capture", {
          meta: { paymentId: payment.id, bookingId: booking.id },
        }),
      });
    } catch (error) {
      // handlePaymentSuccess reports its result by throwing an HttpError with status 200
      if (!(error instanceof HttpCode) || error.statusCode !== 200) throw error;
    }
    res.redirect(`/booking/${encodeURIComponent(bookingUid)}?paypalPaymentStatus=success`);
    return;
  } catch (_err) {
    const uid = typeof req.query.bookingUid === "string" ? encodeURIComponent(req.query.bookingUid) : "";
    res.redirect(`/booking/${uid}?paypalPaymentStatus=failed`);
  }
}

const captureRequestSchema = z.object({
  bookingUid: z.string(),
  token: z.string(),
});
