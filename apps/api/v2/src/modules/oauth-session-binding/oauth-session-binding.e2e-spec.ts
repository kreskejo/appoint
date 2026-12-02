import { INestApplication } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { OAuthClientRepositoryFixture } from "test/fixtures/repository/oauth-client.repository.fixture";
import { TeamRepositoryFixture } from "test/fixtures/repository/team.repository.fixture";
import { TokensRepositoryFixture } from "test/fixtures/repository/tokens.repository.fixture";
import { UserRepositoryFixture } from "test/fixtures/repository/users.repository.fixture";
import { randomString } from "test/utils/randomString";

import { GOOGLE_CALENDAR } from "@calcom/platform-constants";
import type { PlatformOAuthClient, Team, User } from "@calcom/prisma/client";

import { AppModule } from "@/app.module";
import { bootstrap } from "@/bootstrap";
import { HttpExceptionFilter } from "@/filters/http-exception.filter";
import { PrismaExceptionFilter } from "@/filters/prisma-exception.filter";
import { sealOAuthConfirmation, sealOAuthState } from "@/lib/oauth-state/oauth-state";
import { TokensModule } from "@/modules/tokens/tokens.module";
import { UsersModule } from "@/modules/users/users.module";

/**
 * Someone starts a calendar connection for their own account and gets another person to give consent at
 * the provider. Without a tie between the callback and the browser that started the flow, the other
 * person's calendar ends up connected to the first account.
 *
 * The callback used here is the calendar one, in a dry run: it then answers with the return address
 * without contacting the provider, so the test needs no provider credentials.
 */
describe("OAuth callbacks are tied to the signed-in browser", () => {
  const WEB_APP = "http://localhost:3000";
  const RETURN_TO = `${WEB_APP}/after-connect`;
  const CALLBACK = `/v2/calendars/${GOOGLE_CALENDAR}/save`;

  let app: INestApplication;
  let oAuthClient: PlatformOAuthClient;
  let organization: Team;
  let userRepositoryFixture: UserRepositoryFixture;
  let oauthClientRepositoryFixture: OAuthClientRepositoryFixture;
  let teamRepositoryFixture: TeamRepositoryFixture;
  let tokensRepositoryFixture: TokensRepositoryFixture;
  let starter: User;
  let other: User;
  let sealedState: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [PrismaExceptionFilter, HttpExceptionFilter],
      imports: [AppModule, UsersModule, TokensModule],
    }).compile();
    app = moduleRef.createNestApplication();
    bootstrap(app as NestExpressApplication);
    oauthClientRepositoryFixture = new OAuthClientRepositoryFixture(moduleRef);
    userRepositoryFixture = new UserRepositoryFixture(moduleRef);
    teamRepositoryFixture = new TeamRepositoryFixture(moduleRef);
    tokensRepositoryFixture = new TokensRepositoryFixture(moduleRef);

    organization = await teamRepositoryFixture.create({ name: `oauth-binding-organization-${randomString()}` });
    oAuthClient = await oauthClientRepositoryFixture.create(
      organization.id,
      { logo: "logo-url", name: "name", redirectUris: [WEB_APP], permissions: 32 },
      "secret"
    );
    starter = await userRepositoryFixture.createOAuthManagedUser(
      `oauth-binding-starter-${randomString()}@api.com`,
      oAuthClient.id
    );
    other = await userRepositoryFixture.createOAuthManagedUser(
      `oauth-binding-other-${randomString()}@api.com`,
      oAuthClient.id
    );
    const tokens = await tokensRepositoryFixture.createTokens(starter.id, oAuthClient.id);
    sealedState = sealOAuthState(
      JSON.stringify({ accessToken: tokens.accessToken, origin: WEB_APP, redir: RETURN_TO, isDryRun: true })
    );
    await app.init();
  });

  afterAll(async () => {
    await oauthClientRepositoryFixture.delete(oAuthClient.id);
    await teamRepositoryFixture.delete(organization.id);
    await userRepositoryFixture.deleteByEmail(starter.email);
    await userRepositoryFixture.deleteByEmail(other.email);
    await app.close();
  });

  /** What the provider sends the browser back with. Returns the ticket the callback hands to the web app. */
  async function returnFromProvider(): Promise<string> {
    const response = await request(app.getHttpServer())
      .get(CALLBACK)
      .query({ code: "code-from-the-provider", state: sealedState })
      .expect(302);
    const location = new URL(response.headers.location);
    expect(`${location.origin}${location.pathname}`).toBe(`${WEB_APP}/api/oauth/connect-confirm`);
    // Neither the provider's code nor the access token travel in the clear.
    expect(response.headers.location).not.toContain("code-from-the-provider");
    const ticket = location.searchParams.get("t");
    expect(ticket).toBeTruthy();
    return ticket as string;
  }

  it("sends the browser to the web app first and saves nothing", async () => {
    await returnFromProvider();
  });

  it("goes on when the web app confirms the account that started the flow", async () => {
    const ticket = await returnFromProvider();
    const response = await request(app.getHttpServer())
      .get(CALLBACK)
      .query({ t: ticket, confirm: sealOAuthConfirmation(starter.id, ticket) })
      .expect(301);
    expect(response.headers.location).toBe(RETURN_TO);
  });

  it("refuses when another account is signed in in the browser that gave consent", async () => {
    const ticket = await returnFromProvider();
    const response = await request(app.getHttpServer())
      .get(CALLBACK)
      .query({ t: ticket, confirm: sealOAuthConfirmation(other.id, ticket) })
      .expect(403);
    expect(JSON.stringify(response.body)).toContain("started by another account");
  });

  it("refuses a confirmation that was made for another ticket", async () => {
    const ticket = await returnFromProvider();
    const otherTicket = await returnFromProvider();
    await request(app.getHttpServer())
      .get(CALLBACK)
      .query({ t: ticket, confirm: sealOAuthConfirmation(starter.id, otherTicket) })
      .expect(400);
  });

  it("refuses a ticket without a confirmation, and a confirmation the web app did not seal", async () => {
    const ticket = await returnFromProvider();
    await request(app.getHttpServer()).get(CALLBACK).query({ t: ticket }).expect(400);
    await request(app.getHttpServer()).get(CALLBACK).query({ t: ticket, confirm: "v1.AAAA" }).expect(400);
    // A sealed state is not a confirmation, although the same secret made it.
    await request(app.getHttpServer()).get(CALLBACK).query({ t: ticket, confirm: sealedState }).expect(400);
  });

  it("refuses a ticket at another callback than the one it was made for", async () => {
    const ticket = await returnFromProvider();
    await request(app.getHttpServer())
      .get("/v2/stripe/save")
      .query({ t: ticket, confirm: sealOAuthConfirmation(starter.id, ticket) })
      .expect(403);
  });

  it("still refuses a state this server did not seal", async () => {
    await request(app.getHttpServer())
      .get(CALLBACK)
      .query({ code: "code", state: JSON.stringify({ accessToken: "x", origin: WEB_APP }) })
      .expect(400);
  });

  it("goes straight on when the operator switched the check off", async () => {
    process.env.API_OAUTH_SKIP_SESSION_BINDING = "1";
    try {
      const response = await request(app.getHttpServer())
        .get(CALLBACK)
        .query({ code: "code-from-the-provider", state: sealedState })
        .expect(301);
      expect(response.headers.location).toBe(RETURN_TO);
    } finally {
      delete process.env.API_OAUTH_SKIP_SESSION_BINDING;
    }
  });
});
