import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());
vi.mock("@calcom/prisma", () => {
  const prisma = { verificationToken: { findUnique } };
  return { default: prisma, prisma };
});
vi.mock("@calcom/features/auth/signup/utils/validateUsername", () => ({
  validateAndGetCorrectedUsernameInTeam: vi.fn(),
}));

import { findTokenByToken } from "./token";

describe("findTokenByToken (sign-up with a token)", () => {
  beforeEach(() => {
    findUnique.mockReset();
  });

  it("accepts a team invitation", async () => {
    const invite = { id: 1, expires: new Date(Date.now() + 1000), teamId: 9 };
    findUnique.mockResolvedValue(invite);

    await expect(findTokenByToken({ token: "invite" })).resolves.toEqual(invite);
  });

  it("refuses verification tokens that are not an invitation (e-mail, secondary address, address change)", async () => {
    findUnique.mockResolvedValue({ id: 248, expires: new Date(Date.now() + 1000), teamId: null });

    await expect(findTokenByToken({ token: "secondary-email-token" })).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid Token",
    });
  });

  it("refuses unknown tokens with the same error", async () => {
    findUnique.mockResolvedValue(null);

    await expect(findTokenByToken({ token: "deadbeef" })).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid Token",
    });
  });
});
