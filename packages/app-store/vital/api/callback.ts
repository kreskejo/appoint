import type { NextApiRequest, NextApiResponse } from "next";

import prisma from "@calcom/prisma";
import type { Prisma } from "@calcom/prisma/client";

import getInstalledAppPath from "../../_utils/getInstalledAppPath";

/**
 * This is will generate a user token for a client_user_id`
 * @param req
 * @param res
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const userId = req?.session?.user?.id;
  if (!userId) {
    return res.status(401).json({ message: "You must be logged in to do this" });
  }
  try {
    // Vital sends the browser here after linking. The request carries nothing that proves it, so
    // "connected" is only recorded for a user who started the linking (the token step created the
    // credential); for anyone else this address does nothing.
    const vitalCredential = await prisma.credential.findFirst({
      where: { userId, type: "vital_other" },
      select: { id: true },
    });
    if (!vitalCredential) {
      return res.redirect(getInstalledAppPath({ variant: "other", slug: "vital-automation" }));
    }
    const userWithMetadata = await prisma.user.findFirst({
      where: {
        id: userId,
      },
      select: {
        id: true,
        metadata: true,
      },
    });

    await prisma.user.update({
      where: {
        id: userId,
      },
      data: {
        metadata: {
          ...(userWithMetadata?.metadata as Prisma.JsonObject),
          vitalSettings: {
            ...((userWithMetadata?.metadata as Prisma.JsonObject)?.vitalSettings as Prisma.JsonObject),
            connected: true,
          },
        },
      },
    });
    return res.redirect(getInstalledAppPath({ variant: "other", slug: "vital-automation" }));
  } catch (e) {
    return res.status(500).json({ message: "Could not update the Vital connection" });
  }
}
