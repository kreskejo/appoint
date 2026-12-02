import type { NextApiRequest, NextApiResponse } from "next";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeOAuthState, signOAuthState } from "../../../_utils/oauth/encodeOAuthState";
import { decodeOAuthState } from "../../../_utils/oauth/decodeOAuthState";

const createOAuthAppCredential = vi.fn();
const deleteMany = vi.fn();

vi.mock("@calcom/prisma", () => ({
  default: { credential: { deleteMany: (...args: unknown[]) => deleteMany(...args) } },
}));
vi.mock("../../../_utils/oauth/createOAuthAppCredential", () => ({
  default: (...args: unknown[]) => createOAuthAppCredential(...args),
}));
vi.mock("../../lib", () => ({
  LYRA_API_URL: "https://lyra.example",
  getLyraAppKeys: vi.fn().mockResolvedValue({ client_id: "id", client_secret: "secret" }),
}));

const USER_ID = 7;

const mockRes = () => {
  const res = { status: vi.fn(), json: vi.fn(), redirect: vi.fn() };
  res.status.mockReturnValue(res);
  return res as unknown as NextApiResponse & typeof res;
};

const mockReq = (query: Record<string, string>) =>
  ({ query, session: { user: { id: USER_ID } } }) as unknown as NextApiRequest;

describe("lyra OAuth callback state", () => {
  const fetchMock = vi.fn();

  beforeAll(() => {
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret-for-oauth-state");
    vi.stubGlobal("fetch", fetchMock);
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockResolvedValue({
      status: 200,
      json: async () => ({ access_token: "token", expires_in: 3600 }),
    });
  });

  it("rejects a callback without state before exchanging the code", async () => {
    const { default: handler } = await import("../callback");
    const res = mockRes();

    await handler(mockReq({ code: "attacker-code" }), res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createOAuthAppCredential).not.toHaveBeenCalled();
  });

  it("rejects a callback whose state was signed for another user", async () => {
    const { default: handler } = await import("../callback");
    const res = mockRes();

    await handler(mockReq({ code: "attacker-code", state: signOAuthState({ fromApp: false }, 99) }), res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(createOAuthAppCredential).not.toHaveBeenCalled();
  });

  it("stores the credential when the state is signed for the session user", async () => {
    const { default: handler } = await import("../callback");
    const res = mockRes();

    await handler(mockReq({ code: "code", state: signOAuthState({ fromApp: false }, USER_ID) }), res);

    expect(createOAuthAppCredential).toHaveBeenCalledTimes(1);
    expect(res.redirect).toHaveBeenCalledTimes(1);
  });

  it("signs a default state when the install was started without one", () => {
    const encoded = encodeOAuthState(mockReq({}));
    expect(decodeOAuthState(mockReq({ state: encoded }))).toEqual(expect.objectContaining({ fromApp: false }));
  });

  it("signs a default state when the supplied state is not JSON", () => {
    const encoded = encodeOAuthState(mockReq({ state: "{not json" }));
    expect(decodeOAuthState(mockReq({ state: encoded }))).toEqual(expect.objectContaining({ fromApp: false }));
  });
});
