import { AuthMethods } from "@/lib/enums/auth-methods";
import { OAuthClientRepository } from "@/modules/oauth-clients/oauth-client.repository";
import { OAuthClientsOutputService } from "@/modules/oauth-clients/services/oauth-clients/oauth-clients-output.service";
import { TokensRepository } from "@/modules/tokens/tokens.repository";
import { TokensService } from "@/modules/tokens/tokens.service";
import { createMock } from "@golevelup/ts-jest";
import { ExecutionContext } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";

import { APPS_WRITE, SCHEDULE_WRITE } from "@calcom/platform-constants";

import { PermissionsGuard } from "./permissions.guard";

// Every request in this file carries a valid web session cookie, of whatever account.
jest.mock("next-auth/jwt", () => ({
  getToken: jest.fn().mockResolvedValue({ sub: "999" }),
}));

describe("PermissionsGuard and the method a request was authenticated with", () => {
  let guard: PermissionsGuard;
  let reflector: Reflector;

  beforeEach(() => {
    reflector = new Reflector();
    guard = new PermissionsGuard(
      reflector,
      createMock<TokensRepository>(),
      createMock<TokensService>(),
      createMock<ConfigService>({ get: jest.fn().mockReturnValue(null) }),
      createMock<OAuthClientRepository>(),
      createMock<OAuthClientsOutputService>({
        transformOAuthClientPermission: jest.fn().mockReturnValue("SCHEDULE_WRITE"),
      })
    );
    jest.spyOn(reflector, "get").mockReturnValue([SCHEDULE_WRITE]);
    jest.spyOn(guard, "getDecodedThirdPartyAccessToken").mockReturnValue(null);
    jest
      .spyOn(guard, "getOAuthClientByAccessToken")
      .mockResolvedValue({ id: "100", permissions: APPS_WRITE });
  });

  function context(headers: Record<string, string>, authMethod?: AuthMethods): ExecutionContext {
    return createMock<ExecutionContext>({
      switchToHttp: () => ({
        getRequest: () => ({
          headers,
          authMethod,
          get: (headerName: string) => headers[headerName],
        }),
      }),
    });
  }

  it("checks the client's permissions for an access token although a session cookie is sent along", async () => {
    await expect(
      guard.canActivate(context({ Authorization: "Bearer token" }, AuthMethods.ACCESS_TOKEN))
    ).rejects.toThrow("does not have the required permissions=SCHEDULE_WRITE");
  });

  it("checks the client's permissions for a bearer token when no auth guard recorded a method", async () => {
    await expect(guard.canActivate(context({ Authorization: "Bearer token" }))).rejects.toThrow(
      "does not have the required permissions=SCHEDULE_WRITE"
    );
  });

  it("lets a request pass that was authenticated by the session cookie", async () => {
    await expect(guard.canActivate(context({}, AuthMethods.NEXT_AUTH))).resolves.toBe(true);
    await expect(guard.canActivate(context({}))).resolves.toBe(true);
  });

  it("lets a request pass that was authenticated by an API key", async () => {
    await expect(
      guard.canActivate(context({ Authorization: "Bearer cal_x" }, AuthMethods.API_KEY))
    ).resolves.toBe(true);
  });

  it("does not put the access token into the error message", async () => {
    const tokensRepository = createMock<TokensRepository>({
      getAccessTokenClient: jest.fn().mockResolvedValue(undefined),
    });
    const plainGuard = new PermissionsGuard(
      reflector,
      tokensRepository,
      createMock<TokensService>(),
      createMock<ConfigService>(),
      createMock<OAuthClientRepository>(),
      createMock<OAuthClientsOutputService>()
    );
    await expect(plainGuard.getOAuthClientByAccessToken("very-secret-token")).rejects.toThrow(
      /^PermissionsGuard - no oAuth client found for the access token$/
    );
  });
});
