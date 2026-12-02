import { INestApplication } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { EventTypesRepositoryFixture } from "test/fixtures/repository/event-types.repository.fixture";
import { OAuthClientRepositoryFixture } from "test/fixtures/repository/oauth-client.repository.fixture";
import { TeamRepositoryFixture } from "test/fixtures/repository/team.repository.fixture";
import { TokensRepositoryFixture } from "test/fixtures/repository/tokens.repository.fixture";
import { UserRepositoryFixture } from "test/fixtures/repository/users.repository.fixture";
import { randomString } from "test/utils/randomString";

import {
  APPS_READ,
  APPS_WRITE,
  BOOKING_READ,
  EVENT_TYPE_READ,
  EVENT_TYPE_WRITE,
} from "@calcom/platform-constants";
import type { EventType, PlatformOAuthClient, Team, User } from "@calcom/prisma/client";

import { AppModule } from "@/app.module";
import { bootstrap } from "@/bootstrap";
import { HttpExceptionFilter } from "@/filters/http-exception.filter";
import { PrismaExceptionFilter } from "@/filters/prisma-exception.filter";
import { TokensModule } from "@/modules/tokens/tokens.module";
import { UsersModule } from "@/modules/users/users.module";

/**
 * The access token of a managed user is limited to the permissions of its platform OAuth client.
 * The webhook, calendar and conferencing routes used to answer whatever the client was allowed to do.
 */
describe("OAuth client permissions on webhook, calendar and conferencing routes", () => {
  let app: INestApplication;

  let userRepositoryFixture: UserRepositoryFixture;
  let oauthClientRepositoryFixture: OAuthClientRepositoryFixture;
  let teamRepositoryFixture: TeamRepositoryFixture;
  let tokensRepositoryFixture: TokensRepositoryFixture;
  let eventTypesRepositoryFixture: EventTypesRepositoryFixture;

  let organization: Team;
  const clients: PlatformOAuthClient[] = [];
  const users: User[] = [];

  let eventTypeReadOnly: { token: string; eventType: EventType };
  let allowed: { token: string; eventType: EventType };

  async function createManagedUser(permissions: number) {
    const client = await oauthClientRepositoryFixture.create(
      organization.id,
      { logo: "logo-url", name: "name", redirectUris: ["http://localhost:5555"], permissions },
      "secret"
    );
    clients.push(client);
    const user = await userRepositoryFixture.createOAuthManagedUser(
      `permissions-coverage-${randomString()}@api.com`,
      client.id
    );
    users.push(user);
    const tokens = await tokensRepositoryFixture.createTokens(user.id, client.id);
    const eventType = await eventTypesRepositoryFixture.create(
      { title: "Permissions", slug: `permissions-${randomString()}`, length: 30 },
      user.id
    );
    return { token: tokens.accessToken, eventType };
  }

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
    eventTypesRepositoryFixture = new EventTypesRepositoryFixture(moduleRef);

    organization = await teamRepositoryFixture.create({
      name: `permissions-coverage-organization-${randomString()}`,
    });
    // A client that may read event types and nothing else.
    eventTypeReadOnly = await createManagedUser(EVENT_TYPE_READ);
    allowed = await createManagedUser(
      EVENT_TYPE_READ | EVENT_TYPE_WRITE | BOOKING_READ | APPS_READ | APPS_WRITE
    );

    await app.init();
  });

  function call(method: "get" | "post" | "put" | "patch" | "delete", path: string, token: string) {
    return request(app.getHttpServer())[method](path).set("Authorization", `Bearer ${token}`);
  }

  describe("a client without the permission", () => {
    const refused: ["get" | "post" | "put" | "patch" | "delete", string, string][] = [
      ["get", "/v2/webhooks", "BOOKING_READ"],
      ["post", "/v2/webhooks", "BOOKING_READ"],
      ["get", "/v2/webhooks/some-id", "BOOKING_READ"],
      ["patch", "/v2/webhooks/some-id", "BOOKING_READ"],
      ["delete", "/v2/webhooks/some-id", "BOOKING_READ"],
      ["get", "/v2/calendars", "APPS_READ"],
      ["get", "/v2/calendars/busy-times", "APPS_READ"],
      ["get", "/v2/calendars/ics-feed/check", "APPS_READ"],
      ["post", "/v2/calendars/ics-feed/save", "APPS_WRITE"],
      ["get", "/v2/calendars/google/connect", "APPS_WRITE"],
      ["post", "/v2/calendars/apple/credentials", "APPS_WRITE"],
      ["post", "/v2/calendars/google/disconnect", "APPS_WRITE"],
      ["put", "/v2/destination-calendars", "APPS_WRITE"],
      ["post", "/v2/selected-calendars", "APPS_WRITE"],
      ["delete", "/v2/selected-calendars", "APPS_WRITE"],
      ["get", "/v2/conferencing", "APPS_READ"],
      ["get", "/v2/conferencing/default", "APPS_READ"],
      ["post", "/v2/conferencing/google-meet/connect", "APPS_WRITE"],
      ["get", "/v2/conferencing/zoom/oauth/auth-url", "APPS_WRITE"],
      ["post", "/v2/conferencing/google-meet/default", "APPS_WRITE"],
      ["delete", "/v2/conferencing/google-meet/disconnect", "APPS_WRITE"],
    ];

    it.each(refused)("is refused on %s %s", async (method, path, permission) => {
      const response = await call(method, path, eventTypeReadOnly.token).send({});
      expect(response.status).toBe(403);
      expect(response.body.error.message).toContain("does not have the required permissions");
      expect(response.body.error.message).toContain(permission);
    });

    it("may read but not create the webhooks of its own event type", async () => {
      const path = `/v2/event-types/${eventTypeReadOnly.eventType.id}/webhooks`;
      // Reading needs BOOKING_READ besides EVENT_TYPE_READ: a webhook hands out booking data.
      const read = await call("get", path, eventTypeReadOnly.token);
      expect(read.status).toBe(403);
      const created = await call("post", path, eventTypeReadOnly.token).send({
        subscriberUrl: "https://example.com/hook",
        triggers: ["BOOKING_CREATED"],
        active: true,
      });
      expect(created.status).toBe(403);
    });
  });

  describe("a client with the permission", () => {
    it("lists and creates webhooks", async () => {
      const list = await call("get", "/v2/webhooks", allowed.token);
      expect(list.status).toBe(200);

      const created = await call("post", "/v2/webhooks", allowed.token).send({
        subscriberUrl: `https://example.com/hook-${randomString()}`,
        triggers: ["BOOKING_CREATED"],
        active: true,
      });
      expect(created.status).toBe(201);

      const removed = await call("delete", `/v2/webhooks/${created.body.data.id}`, allowed.token);
      expect(removed.status).toBe(200);
    });

    it("lists the webhooks of its event type", async () => {
      const list = await call("get", `/v2/event-types/${allowed.eventType.id}/webhooks`, allowed.token);
      expect(list.status).toBe(200);
    });

    it("lists conferencing apps", async () => {
      const list = await call("get", "/v2/conferencing", allowed.token);
      expect(list.status).toBe(200);
    });
  });

  afterAll(async () => {
    for (const client of clients) {
      await oauthClientRepositoryFixture.delete(client.id);
    }
    for (const user of users) {
      await userRepositoryFixture.deleteByEmail(user.email);
    }
    await teamRepositoryFixture.delete(organization.id);
    await app.close();
  });
});
