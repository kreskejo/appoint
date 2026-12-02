/// <reference types="@calcom/types/next-auth" />
import { getRoomNameFromRecordingId } from "@calcom/app-store/dailyvideo/lib/VideoApiAdapter";
import { getDownloadLinkOfCalVideoByRecordingId } from "@calcom/features/conferencing/lib/videoClient";
import { IS_SELF_HOSTED } from "@calcom/lib/constants";

import { TRPCError } from "@trpc/server";

import { assertCalVideoRoomAccess } from "./assertCalVideoRoomAccess";
import type { WithSession } from "../../../createContext";
import type { TGetDownloadLinkOfCalVideoRecordingsInputSchema } from "./getDownloadLinkOfCalVideoRecordings.schema";

type GetDownloadLinkOfCalVideoRecordingsHandlerOptions = {
  ctx: WithSession;
  input: TGetDownloadLinkOfCalVideoRecordingsInputSchema;
};

export const getDownloadLinkOfCalVideoRecordingsHandler = async ({
  input,
  ctx,
}: GetDownloadLinkOfCalVideoRecordingsHandlerOptions) => {
  const { recordingId } = input;
  const { session } = ctx;

  const isDownloadAllowed = IS_SELF_HOSTED || session?.user?.belongsToActiveTeam;

  if (!isDownloadAllowed) {
    throw new TRPCError({
      code: "FORBIDDEN",
    });
  }

  const userId = session?.user?.id;
  if (!userId) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  // The recording id comes from the client; resolve its room and check that the user hosts it.
  let roomName: string;
  try {
    roomName = await getRoomNameFromRecordingId(recordingId);
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST" });
  }
  await assertCalVideoRoomAccess({ userId, roomName });

  try {
    const res = await getDownloadLinkOfCalVideoByRecordingId(recordingId);
    return res;
  } catch (err) {
    throw new TRPCError({
      code: "BAD_REQUEST",
    });
  }
};
