import { beforeEach, describe, expect, it, vi } from "vitest";

const { findFirst, getRecordings, getDownloadLink, getRoomName, getMeetingInformation } = vi.hoisted(() => ({
  findFirst: vi.fn(),
  getRecordings: vi.fn(),
  getDownloadLink: vi.fn(),
  getRoomName: vi.fn(),
  getMeetingInformation: vi.fn(),
}));

vi.mock("@calcom/prisma", () => ({ prisma: { bookingReference: { findFirst } }, default: {} }));
vi.mock("@calcom/features/conferencing/lib/videoClient", () => ({
  getRecordingsOfCalVideoByRoomName: getRecordings,
  getDownloadLinkOfCalVideoByRecordingId: getDownloadLink,
}));
vi.mock("@calcom/app-store/dailyvideo/lib/VideoApiAdapter", () => ({
  getRoomNameFromRecordingId: getRoomName,
}));
vi.mock("@calcom/app-store/video.adapters.generated", () => ({
  VideoApiAdapterMap: {
    dailyvideo: Promise.resolve({ default: () => ({ getMeetingInformation }) }),
  },
}));
vi.mock("@calcom/lib/constants", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@calcom/lib/constants")>()),
  IS_SELF_HOSTED: true,
}));

import { getCalVideoRecordingsHandler } from "./getCalVideoRecordings.handler";
import { getDownloadLinkOfCalVideoRecordingsHandler } from "./getDownloadLinkOfCalVideoRecordings.handler";
import { getMeetingInformationHandler } from "./getMeetingInformation.handler";

const USER_ID = 7;
const ctx = { user: { id: USER_ID }, session: { user: { id: USER_ID } } } as never;

const asStranger = () => findFirst.mockResolvedValue(null);
const asHost = () => findFirst.mockResolvedValue({ id: 1 });

describe("Cal Video room access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRecordings.mockResolvedValue({ data: [{ id: "rec" }] });
    getDownloadLink.mockResolvedValue({ download_link: "https://daily.example/rec" });
    getMeetingInformation.mockResolvedValue({ data: [] });
    getRoomName.mockResolvedValue("room-1");
  });

  it("refuses the recordings of a room whose booking the user does not host", async () => {
    asStranger();

    await expect(getCalVideoRecordingsHandler({ ctx, input: { roomName: "room-1" } })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(getRecordings).not.toHaveBeenCalled();
  });

  it("returns the recordings to the organizer or a host and scopes the lookup to them", async () => {
    asHost();

    await expect(getCalVideoRecordingsHandler({ ctx, input: { roomName: "room-1" } })).resolves.toEqual({
      data: [{ id: "rec" }],
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          uid: "room-1",
          type: "daily_video",
          booking: {
            OR: [{ userId: USER_ID }, { eventType: { hosts: { some: { userId: USER_ID } } } }],
          },
        },
      })
    );
  });

  it("refuses a download link for a recording of a foreign room", async () => {
    asStranger();

    await expect(
      getDownloadLinkOfCalVideoRecordingsHandler({ ctx, input: { recordingId: "rec" } })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDownloadLink).not.toHaveBeenCalled();
  });

  it("returns a download link for a recording of the user's own room", async () => {
    asHost();

    await expect(
      getDownloadLinkOfCalVideoRecordingsHandler({ ctx, input: { recordingId: "rec" } })
    ).resolves.toEqual({ download_link: "https://daily.example/rec" });
    expect(getRoomName).toHaveBeenCalledWith("rec");
  });

  it("refuses meeting information of a foreign room", async () => {
    asStranger();

    await expect(getMeetingInformationHandler({ ctx, input: { roomName: "room-1" } })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(getMeetingInformation).not.toHaveBeenCalled();
  });

  it("returns meeting information of the user's own room", async () => {
    asHost();

    await expect(getMeetingInformationHandler({ ctx, input: { roomName: "room-1" } })).resolves.toEqual({
      data: [],
    });
  });
});
