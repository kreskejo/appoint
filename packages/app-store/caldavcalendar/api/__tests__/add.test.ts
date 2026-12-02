import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { listCalendars, credentialCreate } = vi.hoisted(() => ({
  listCalendars: vi.fn(),
  credentialCreate: vi.fn(),
}));

vi.mock("@calcom/prisma", () => ({
  default: {
    user: { findFirstOrThrow: vi.fn().mockResolvedValue({ id: 1, email: "user@example.com" }) },
    credential: { create: credentialCreate },
  },
}));
vi.mock("@calcom/lib/crypto", () => ({ symmetricEncrypt: () => "encrypted" }));
vi.mock("../../lib", () => ({ BuildCalendarService: () => ({ listCalendars }) }));
vi.mock("../../../_utils/getInstalledAppPath", () => ({ default: () => "/apps/installed/calendar" }));

import handler from "../add";

const post = (url: unknown) =>
  ({ method: "POST", body: { username: "u", password: "p", url }, session: { user: { id: 1 } } }) as unknown as NextApiRequest;

const mockRes = () => {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  return res as unknown as NextApiResponse & typeof res;
};

describe("caldav add", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCalendars.mockResolvedValue([]);
  });

  it.each([
    ["a cloud metadata address", "http://169.254.169.254/latest/meta-data/"],
    ["a non-HTTP scheme", "file:///etc/passwd"],
    ["a value that is not a URL", "not a url"],
  ])("refuses %s without connecting", async (_label, url) => {
    const res = mockRes();

    await handler(post(url), res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(listCalendars).not.toHaveBeenCalled();
    expect(credentialCreate).not.toHaveBeenCalled();
  });

  it("connects to an ordinary CalDAV server and stores the credential", async () => {
    const res = mockRes();

    await handler(post("https://dav.example.com/remote.php/dav"), res);

    expect(listCalendars).toHaveBeenCalledTimes(1);
    expect(credentialCreate).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
