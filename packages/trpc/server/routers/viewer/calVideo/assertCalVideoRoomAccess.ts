import { prisma } from "@calcom/prisma";
import { TRPCError } from "@trpc/server";

/**
 * A Cal Video room belongs to a booking. Only the booking's organizer and the hosts of its
 * event type may read the room's recordings and meeting information; the room name comes from
 * the client and is known to every participant of the call.
 */
export async function assertCalVideoRoomAccess({
  userId,
  roomName,
}: {
  userId: number;
  roomName: string;
}): Promise<void> {
  const reference = await prisma.bookingReference.findFirst({
    where: {
      uid: roomName,
      type: "daily_video",
      booking: {
        OR: [{ userId }, { eventType: { hosts: { some: { userId } } } }],
      },
    },
    select: { id: true },
  });

  if (!reference) {
    throw new TRPCError({ code: "FORBIDDEN" });
  }
}
