import { sha256Hash } from "@/lib/api-key";
import { AuthMethods } from "@/lib/enums/auth-methods";
import { ApiKeysRepository } from "@/modules/api-keys/api-keys-repository";
import { MembershipsRepository } from "@/modules/memberships/memberships.repository";
import { OAuthClientRepository } from "@/modules/oauth-clients/oauth-client.repository";
import { OAuthFlowService } from "@/modules/oauth-clients/services/oauth-flow.service";
import { TokensRepository } from "@/modules/tokens/tokens.repository";
import { TokensService } from "@/modules/tokens/tokens.service";
import { UsersService } from "@/modules/users/services/users.service";
import { UsersRepository } from "@/modules/users/users.repository";
import { createMock } from "@golevelup/ts-jest";
import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { getToken } from "next-auth/jwt";

import { ApiAuthGuardRequest, ApiAuthStrategy } from "./api-auth.strategy";

jest.mock("next-auth/jwt", () => ({ getToken: jest.fn() }));

describe("ApiAuthStrategy", () => {
  const owner = { id: 15, locked: false, role: "USER", profiles: [], movedToProfile: null };
  const member = { id: 20, locked: false, role: "USER", profiles: [], movedToProfile: null };

  const users = { findByIdWithProfile: jest.fn(), findOwnerByTeamIdWithProfile: jest.fn() };
  const apiKeys = { getApiKeyFromHash: jest.fn() };
  const oauthClients = { getOAuthClientWithOrganization: jest.fn() };
  const memberships = { findPlatformOwnerUserId: jest.fn(), findPlatformAdminUserId: jest.fn() };
  const tokens = { getAccessTokenClient: jest.fn(), getAccessTokenOwnerId: jest.fn() };
  const oauthFlow = { validateAccessToken: jest.fn() };
  const tokensService = { getDecodedThirdPartyAccessToken: jest.fn() };

  let strategy: ApiAuthStrategy;
  let success: jest.Mock;
  let error: jest.Mock;

  function request(args: {
    method?: string;
    route?: string;
    headers?: Record<string, string>;
    params?: Record<string, string>;
  }): ApiAuthGuardRequest {
    const headers = Object.fromEntries(
      Object.entries(args.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value])
    );
    return {
      method: args.method ?? "GET",
      route: { path: args.route ?? "/v2/me" },
      path: args.route ?? "/v2/me",
      params: args.params ?? {},
      headers,
      get: (name: string) => headers[name.toLowerCase()],
    } as unknown as ApiAuthGuardRequest;
  }

  beforeEach(() => {
    jest.resetAllMocks();
    strategy = new ApiAuthStrategy(
      createMock<ConfigService>({ get: jest.fn().mockReturnValue(undefined) }),
      oauthFlow as unknown as OAuthFlowService,
      tokens as unknown as TokensRepository,
      tokensService as unknown as TokensService,
      users as unknown as UsersRepository,
      apiKeys as unknown as ApiKeysRepository,
      oauthClients as unknown as OAuthClientRepository,
      { getUserMainOrgId: jest.fn().mockReturnValue(null) } as unknown as UsersService,
      memberships as unknown as MembershipsRepository
    );
    success = jest.fn();
    error = jest.fn();
    strategy.success = success;
    strategy.error = error;
    (getToken as jest.Mock).mockResolvedValue(null);
  });

  describe("API keys", () => {
    const key = "cal_abc";
    const keyRow = (overrides: Record<string, unknown>) => ({
      userId: member.id,
      teamId: null,
      team: null,
      expiresAt: null,
      ...overrides,
    });

    beforeEach(() => {
      users.findByIdWithProfile.mockResolvedValue(member);
    });

    it("looks the key up by its hash", async () => {
      apiKeys.getApiKeyFromHash.mockResolvedValue(keyRow({}));
      await strategy.authenticate(request({ headers: { Authorization: `Bearer ${key}` } }));
      expect(apiKeys.getApiKeyFromHash).toHaveBeenCalledWith(sha256Hash("abc"));
      expect(success).toHaveBeenCalledWith(expect.objectContaining({ id: member.id }));
    });

    it("does not make an ordinary team the request's organization", async () => {
      apiKeys.getApiKeyFromHash.mockResolvedValue(keyRow({ teamId: 1, team: { isOrganization: false } }));
      const req = request({ headers: { Authorization: `Bearer ${key}` } });
      await strategy.authenticate(req);
      expect(success).toHaveBeenCalled();
      expect(req.organizationId).toBeNull();
    });

    it("keeps the organization of an organization API key", async () => {
      apiKeys.getApiKeyFromHash.mockResolvedValue(keyRow({ teamId: 4, team: { isOrganization: true } }));
      const req = request({ headers: { Authorization: `Bearer ${key}` } });
      await strategy.authenticate(req);
      expect(req.organizationId).toBe(4);
    });

    it("rejects a key from the moment it expires, not from the next day on", async () => {
      apiKeys.getApiKeyFromHash.mockResolvedValue(keyRow({ expiresAt: new Date(Date.now() - 1000) }));
      await strategy.authenticate(request({ headers: { Authorization: `Bearer ${key}` } }));
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0]).toBeInstanceOf(UnauthorizedException);
      expect(error.mock.calls[0][0].message).toContain("expired");
    });

    it("rejects a locked account", async () => {
      apiKeys.getApiKeyFromHash.mockResolvedValue(keyRow({}));
      users.findByIdWithProfile.mockResolvedValue({ ...member, locked: true });
      await strategy.authenticate(request({ headers: { Authorization: `Bearer ${key}` } }));
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0].message).toContain("locked");
    });
  });

  describe("OAuth client credentials", () => {
    const credentials = { "x-cal-client-id": "client-1", "x-cal-secret-key": "s3cret" };
    const client = (organization: { isOrganization: boolean; isPlatform: boolean }) => ({
      id: "client-1",
      secret: "s3cret",
      organizationId: 4,
      organization,
    });

    beforeEach(() => {
      oauthClients.getOAuthClientWithOrganization.mockResolvedValue(
        client({ isOrganization: true, isPlatform: true })
      );
      memberships.findPlatformOwnerUserId.mockResolvedValue(owner.id);
      users.findByIdWithProfile.mockResolvedValue(owner);
    });

    it("authenticates on a documented route", async () => {
      const req = request({
        route: "/v2/oauth-clients/:clientId/users",
        params: { clientId: "client-1" },
        headers: { "x-cal-secret-key": "s3cret" },
      });
      await strategy.authenticate(req);
      expect(success).toHaveBeenCalledWith(expect.objectContaining({ id: owner.id }));
      expect(req.authMethod).toBe(AuthMethods.OAUTH_CLIENT);
      expect(req.organizationId).toBe(4);
    });

    it.each([
      ["GET", "/v2/me"],
      ["PATCH", "/v2/me"],
      ["PATCH", "/v2/oauth-clients/:clientId"],
      ["GET", "/v2/schedules"],
    ])("is refused on %s %s, where it would act as the organization owner", async (method, route) => {
      await strategy.authenticate(request({ method, route, headers: credentials }));
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0]).toBeInstanceOf(ForbiddenException);
      expect(oauthClients.getOAuthClientWithOrganization).not.toHaveBeenCalled();
    });

    it("rejects a wrong secret", async () => {
      await strategy.authenticate(
        request({
          method: "POST",
          route: "/v2/bookings",
          headers: { ...credentials, "x-cal-secret-key": "no" },
        })
      );
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0].message).toContain("Invalid client secret");
    });

    it("rejects a client that hangs on an ordinary team", async () => {
      oauthClients.getOAuthClientWithOrganization.mockResolvedValue(
        client({ isOrganization: false, isPlatform: false })
      );
      await strategy.authenticate(request({ method: "POST", route: "/v2/bookings", headers: credentials }));
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0].message).toContain("does not belong to an organization");
      expect(users.findByIdWithProfile).not.toHaveBeenCalled();
    });

    it("rejects when the owner's account is locked", async () => {
      users.findByIdWithProfile.mockResolvedValue({ ...owner, locked: true });
      await strategy.authenticate(request({ method: "POST", route: "/v2/bookings", headers: credentials }));
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0].message).toContain("locked");
    });
  });

  describe("web session cookie", () => {
    const webApp = process.env.WEB_APP_URL;

    beforeEach(() => {
      process.env.WEB_APP_URL = "https://app.example.com";
      (getToken as jest.Mock).mockResolvedValue({ sub: String(member.id) });
      users.findByIdWithProfile.mockResolvedValue(member);
    });

    afterAll(() => {
      process.env.WEB_APP_URL = webApp;
    });

    it("authenticates a read from anywhere and a write from the web app", async () => {
      await strategy.authenticate(request({ headers: { Origin: "https://evil.example" } }));
      await strategy.authenticate(
        request({ method: "POST", headers: { Origin: "https://app.example.com" } })
      );
      expect(success).toHaveBeenCalledTimes(2);
    });

    it("refuses a state-changing request another site makes with the user's cookie", async () => {
      await strategy.authenticate(
        request({
          method: "POST",
          route: "/v2/conferencing/:app/connect",
          headers: { Origin: "https://evil.example" },
        })
      );
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0]).toBeInstanceOf(ForbiddenException);
      expect(users.findByIdWithProfile).not.toHaveBeenCalled();
    });

    it("rejects a locked account", async () => {
      users.findByIdWithProfile.mockResolvedValue({ ...member, locked: true });
      await strategy.authenticate(request({}));
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0].message).toContain("locked");
    });

    it("rejects a session from before the user's sessions were invalidated", async () => {
      const invalidatedAt = new Date("2026-11-27T12:00:00Z");
      users.findByIdWithProfile.mockResolvedValue({ ...member, sessionsInvalidatedAt: invalidatedAt });

      (getToken as jest.Mock).mockResolvedValue({ sub: "20", signedInAt: invalidatedAt.getTime() - 1 });
      await strategy.authenticate(request({}));
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0].message).toContain("no longer valid");

      (getToken as jest.Mock).mockResolvedValue({ sub: "20", signedInAt: invalidatedAt.getTime() + 1 });
      await strategy.authenticate(request({}));
      expect(success).toHaveBeenCalledTimes(1);
    });

    it("gives administrator rights only to an active administrator", async () => {
      const env = process.env as Record<string, string | undefined>;
      const nodeEnv = env.NODE_ENV;
      const e2eFlag = env.NEXT_PUBLIC_IS_E2E;
      env.NODE_ENV = "production";
      delete env.NEXT_PUBLIC_IS_E2E;
      try {
        const admin = { ...member, role: "ADMIN", identityProvider: "CAL", twoFactorEnabled: true };
        users.findByIdWithProfile.mockResolvedValue(admin);

        (getToken as jest.Mock).mockResolvedValue({ sub: "20", role: "INACTIVE_ADMIN" });
        await strategy.authenticate(request({}));
        expect(success).toHaveBeenLastCalledWith(expect.objectContaining({ isSystemAdmin: false }));

        (getToken as jest.Mock).mockResolvedValue({ sub: "20", role: "ADMIN" });
        await strategy.authenticate(request({}));
        expect(success).toHaveBeenLastCalledWith(expect.objectContaining({ isSystemAdmin: true }));
      } finally {
        env.NODE_ENV = nodeEnv;
        if (e2eFlag !== undefined) env.NEXT_PUBLIC_IS_E2E = e2eFlag;
      }
    });
  });

  describe("managed user access tokens", () => {
    it("rejects a locked account", async () => {
      oauthFlow.validateAccessToken.mockResolvedValue(true);
      tokens.getAccessTokenClient.mockResolvedValue({ id: "client-1", redirectUris: [] });
      tokens.getAccessTokenOwnerId.mockResolvedValue(member.id);
      users.findByIdWithProfile.mockResolvedValue({ ...member, locked: true });
      tokensService.getDecodedThirdPartyAccessToken.mockReturnValue(null);

      await strategy.authenticate(request({ headers: { Authorization: "Bearer some-access-token" } }));
      expect(success).not.toHaveBeenCalled();
      expect(error.mock.calls[0][0].message).toContain("locked");
    });
  });
});
