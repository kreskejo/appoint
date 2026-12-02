import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findValidPasswordResetRequest: vi.fn(),
  clearSessionCache: vi.fn(),
  userUpdate: vi.fn(),
  requestUpdateMany: vi.fn(),
  body: {} as Record<string, unknown>,
}));

vi.mock("app/api/defaultResponderForAppDir", () => ({
  defaultResponderForAppDir: (handler: (req: NextRequest) => Promise<Response>) => (req: NextRequest) =>
    handler(req),
}));
vi.mock("app/api/parseRequestData", () => ({ parseRequestData: vi.fn(async () => mocks.body) }));
vi.mock("next/headers", () => ({
  cookies: vi.fn().mockResolvedValue({
    get: (name: string) => (name === "calcom.csrf_token" ? { value: "csrf" } : undefined),
    delete: vi.fn(),
  }),
}));
vi.mock("@calcom/features/auth/lib/passwordResetRequest", () => ({
  findValidPasswordResetRequest: mocks.findValidPasswordResetRequest,
}));
vi.mock("@calcom/features/auth/lib/getServerSession", () => ({ clearSessionCache: mocks.clearSessionCache }));
vi.mock("@calcom/lib/auth/hashPassword", () => ({ hashPassword: vi.fn(async () => "hashed") }));
vi.mock("@calcom/prisma", () => {
  const prisma = {
    user: { update: mocks.userUpdate },
    resetPasswordRequest: { updateMany: mocks.requestUpdateMany },
  };
  return { default: prisma, prisma };
});

import { POST } from "../route";

const TOKEN = "a".repeat(64);
const post = (requestId: unknown) => {
  mocks.body = { csrfToken: "csrf", password: "New-password-5678", requestId };
  const req = { headers: new Headers({ "x-forwarded-for": "198.51.100.7" }) } as unknown as NextRequest;
  return (POST as unknown as (req: NextRequest) => Promise<Response>)(req);
};

describe("POST /api/auth/reset-password", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findValidPasswordResetRequest.mockResolvedValue({ id: "row-id", email: "victim@example.com" });
    mocks.requestUpdateMany.mockResolvedValue({ count: 1 });
    mocks.userUpdate.mockResolvedValue({});
  });

  it("looks the request up by the token and sets the password", async () => {
    const res = await post(TOKEN);

    expect(res.status).toBe(201);
    expect(mocks.findValidPasswordResetRequest).toHaveBeenCalledWith(TOKEN);
    expect(mocks.userUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: "victim@example.com" } })
    );
  });

  it("changes nothing for a value that is not a valid token, such as a guessed row id", async () => {
    mocks.findValidPasswordResetRequest.mockResolvedValue(null);

    const res = await post("cmwyrvi8u000j07wc9bm1qxtv");

    expect(res.status).toBe(404);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
    expect(mocks.requestUpdateMany).not.toHaveBeenCalled();
  });

  it("is single use: the request is expired before the password is touched, and a lost race changes nothing", async () => {
    await post(TOKEN);
    const claim = mocks.requestUpdateMany.mock.calls[0][0];
    expect(claim.where.id).toBe("row-id");
    expect(claim.where.expires.gt).toBeInstanceOf(Date);
    expect(claim.data.expires).toBeInstanceOf(Date);
    expect(mocks.requestUpdateMany.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.userUpdate.mock.invocationCallOrder[0]
    );

    vi.clearAllMocks();
    mocks.findValidPasswordResetRequest.mockResolvedValue({ id: "row-id", email: "victim@example.com" });
    mocks.requestUpdateMany.mockResolvedValue({ count: 0 });

    expect((await post(TOKEN)).status).toBe(404);
    expect(mocks.userUpdate).not.toHaveBeenCalled();
  });

  it("ends the sessions that existed before the reset", async () => {
    const before = Date.now();
    await post(TOKEN);

    const data = mocks.userUpdate.mock.calls[0][0].data;
    expect(data.sessionsInvalidatedAt).toBeInstanceOf(Date);
    expect(data.sessionsInvalidatedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(mocks.clearSessionCache).toHaveBeenCalled();
  });
});
