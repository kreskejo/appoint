jest.mock("@/modules/prisma/prisma-read.service", () => ({ PrismaReadService: class {} }));
jest.mock("@/modules/prisma/prisma-write.service", () => ({ PrismaWriteService: class {} }));
jest.mock("@/modules/redis/redis.service", () => ({ RedisService: class {} }));
jest.mock("@/modules/jwt/jwt.service", () => ({ JwtService: class {} }));
jest.mock("@calcom/platform-libraries", () => ({}), { virtual: true });

import { OAuthClientRepository } from "@/modules/oauth-clients/oauth-client.repository";
import { OAuthFlowService } from "@/modules/oauth-clients/services/oauth-flow.service";
import { TokensRepository } from "@/modules/tokens/tokens.repository";

const now = new Date("2026-11-24T12:00:00Z");

describe("token expiry", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("does not resolve the owner of an expired access token", async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const repository = new TokensRepository(
      { prisma: { accessToken: { findFirst } } } as never,
      {} as never,
      {} as never
    );

    await repository.getAccessTokenOwnerId("secret");

    expect(findFirst.mock.calls[0][0].where).toEqual({ secret: "secret", expiresAt: { gt: now } });
  });

  it("does not accept an expired refresh token", async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const repository = new OAuthClientRepository(
      { prisma: { platformOAuthClient: { findFirst } } } as never,
      {} as never
    );

    await repository.getOAuthClientWithRefreshSecret("client", "client-secret", "refresh");

    expect(findFirst.mock.calls[0][0].include.refreshToken.where).toEqual({
      secret: "refresh",
      expiresAt: { gt: now },
    });
  });

  it("does not cache the owner of an access token beyond the token's life", async () => {
    const setex = jest.fn();
    const tokensRepository = {
      getAccessTokenOwnerId: jest.fn().mockResolvedValue(7),
      getAccessTokenExpiryDate: jest.fn().mockResolvedValue(new Date(now.getTime() + 90 * 1000)),
    };
    const service = new OAuthFlowService(
      tokensRepository as never,
      {} as never,
      { redis: { get: jest.fn().mockResolvedValue(null), setex } } as never
    );

    await expect(service.getOwnerId("secret")).resolves.toBe(7);

    expect(setex).toHaveBeenCalledWith(expect.any(String), 90, 7);
  });
});
