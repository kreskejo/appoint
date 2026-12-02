import { OAuthClientRepository } from "@/modules/oauth-clients/oauth-client.repository";
import { PrismaReadService } from "@/modules/prisma/prisma-read.service";
import { PrismaWriteService } from "@/modules/prisma/prisma-write.service";
import { isUsableSecret, TokensRepository } from "@/modules/tokens/tokens.repository";
import { JwtService } from "@/modules/jwt/jwt.service";

describe("lookups by secret", () => {
  const platformOAuthClient = { findFirst: jest.fn(), findUnique: jest.fn() };
  const accessToken = { findFirst: jest.fn() };
  const prisma = { platformOAuthClient, accessToken };
  const dbRead = { prisma } as unknown as PrismaReadService;
  const dbWrite = { prisma } as unknown as PrismaWriteService;

  beforeEach(() => {
    jest.resetAllMocks();
    platformOAuthClient.findFirst.mockResolvedValue({ id: "client-1", refreshToken: [{ secret: "rt" }] });
    platformOAuthClient.findUnique.mockResolvedValue({ id: "client-1", authorizationTokens: [] });
    accessToken.findFirst.mockResolvedValue({ userId: 6, expiresAt: new Date(), client: { id: "client-1" } });
  });

  it("isUsableSecret accepts non-empty strings only", () => {
    expect(isUsableSecret("x")).toBe(true);
    expect(isUsableSecret("")).toBe(false);
    expect(isUsableSecret(undefined)).toBe(false);
    expect(isUsableSecret(null)).toBe(false);
    expect(isUsableSecret(["x"])).toBe(false);
  });

  it("does not find an OAuth client for a refresh without the client secret", async () => {
    const repository = new OAuthClientRepository(dbRead, dbWrite);
    const missing = undefined as unknown as string;

    await expect(repository.getOAuthClientWithRefreshSecret("client-1", missing, "rt")).resolves.toBeNull();
    await expect(repository.getOAuthClientWithRefreshSecret("client-1", "", "rt")).resolves.toBeNull();
    await expect(repository.getOAuthClientWithRefreshSecret("client-1", "s", missing)).resolves.toBeNull();
    expect(platformOAuthClient.findFirst).not.toHaveBeenCalled();

    await repository.getOAuthClientWithRefreshSecret("client-1", "s", "rt");
    expect(platformOAuthClient.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "client-1", secret: "s" } })
    );
  });

  it("does not find an OAuth client for a code exchange without the client secret", async () => {
    const repository = new OAuthClientRepository(dbRead, dbWrite);
    const missing = undefined as unknown as string;
    await expect(repository.getOAuthClientWithAuthTokens("code", "client-1", missing)).resolves.toBeNull();
    expect(platformOAuthClient.findUnique).not.toHaveBeenCalled();
  });

  it("does not return some access token when the token is missing", async () => {
    const repository = new TokensRepository(dbRead, dbWrite, {} as JwtService);
    const missing = undefined as unknown as string;
    await expect(repository.getAccessTokenOwnerId(missing)).resolves.toBeUndefined();
    await expect(repository.getAccessTokenExpiryDate(missing)).resolves.toBeUndefined();
    await expect(repository.getAccessTokenClient("")).resolves.toBeUndefined();
    expect(accessToken.findFirst).not.toHaveBeenCalled();
  });
});
