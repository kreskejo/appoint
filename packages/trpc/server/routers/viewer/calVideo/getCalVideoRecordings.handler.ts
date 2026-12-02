import { getRecordingsOfCalVideoByRoomName } from "@calcom/features/conferencing/lib/videoClient";
import type { TrpcSessionUser } from "@calcom/trpc/server/types";

import { TRPCError } from "@trpc/server";

import { assertCalVideoRoomAccess } from "./assertCalVideoRoomAccess";
import type { TGetCalVideoRecordingsInputSchema } from "./getCalVideoRecordings.schema";

type GetCalVideoRecordingsOptions = {
  ctx: {
    user: NonNullable<TrpcSessionUser>;
  };
  input: TGetCalVideoRecordingsInputSchema;
};

export const getCalVideoRecordingsHandler = async ({ ctx, input }: GetCalVideoRecordingsOptions) => {
  const { roomName } = input;

  await assertCalVideoRoomAccess({ userId: ctx.user.id, roomName });

  try {
    const res = await getRecordingsOfCalVideoByRoomName(roomName);
    return res;
  } catch (err) {
    throw new TRPCError({
      code: "BAD_REQUEST",
    });
  }
};
