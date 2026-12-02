import type { NextApiRequest, NextApiResponse } from "next";
import Queue from "queue";
import { z, ZodError } from "zod";

import { getServerErrorFromUnknown } from "@calcom/lib/server/getServerErrorFromUnknown";
import prisma from "@calcom/prisma";
import { BookingStatus } from "@calcom/prisma/enums";

import { Reschedule } from "../lib";

const wipeMyCalendarBodySchema = z.object({
  initialDate: z.string().datetime({ offset: true }),
  endDate: z.string().datetime({ offset: true }),
});

const isJsonRequest = (req: NextApiRequest) =>
  String(req.headers?.["content-type"] ?? "")
    .toLowerCase()
    .startsWith("application/json");

/**
 * /api/integrations/wipemycalother/wipe
 * @param req
 * @param res
 */
const handler = async (req: NextApiRequest, res: NextApiResponse) => {
  if (!req.session?.user?.id) {
    return res.status(401).json({ message: "You must be logged in to do this" });
  }

  // Cancelling every booking of a time range is what this app is for: it has to be installed by the
  // user. A browser form cannot send JSON, so the content type keeps other sites from posting here.
  const installed = await prisma.credential.findFirst({
    where: { type: "wipemycal_other", userId: req.session.user.id },
    select: { id: true },
  });
  if (!installed) {
    return res.status(403).json({ message: "Wipe my Cal is not installed" });
  }

  try {
    const { initialDate, endDate } = wipeMyCalendarBodySchema.parse(req.body);

    const todayBookings = await prisma.booking.findMany({
      where: {
        startTime: {
          gte: initialDate,
        },
        endTime: {
          lte: endDate,
        },
        status: {
          in: [BookingStatus.ACCEPTED, BookingStatus.PENDING],
        },
        userId: req.session.user.id,
      },
      select: {
        id: true,
        uid: true,
        status: true,
      },
    });

    const q = new Queue({ results: [] });
    if (todayBookings.length > 0) {
      todayBookings.forEach((booking) =>
        q.push(() => {
          return Reschedule(booking.uid, "");
        })
      );
    }
    await q.start();
  } catch (error: unknown) {
    const httpError = getServerErrorFromUnknown(error);
    return res.status(httpError.statusCode).json({ message: httpError.message });
  }
  return res.status(200).json({ success: true });
};

function validate(handler: (req: NextApiRequest, res: NextApiResponse) => Promise<NextApiResponse | void>) {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method === "POST") {
      if (!isJsonRequest(req)) {
        return res.status(415).json({ message: "Content-Type must be application/json" });
      }
      try {
        wipeMyCalendarBodySchema.parse(req.body);
      } catch (error) {
        if (error instanceof ZodError && error?.name === "ZodError") {
          return res.status(400).json(error?.issues);
        }
        return res.status(400).json({ message: "Invalid request" });
      }
    } else {
      return res.status(405).json({ message: "Method not allowed" });
    }
    await handler(req, res);
  };
}

export default validate(handler);
