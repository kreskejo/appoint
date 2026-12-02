import { createCipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "../lib/fixtures";

/**
 * Walks a calendar connection through both servers: the API's callback, the web app's sign-in
 * confirmation and the callback again. It needs a running API that shares CALENDSO_ENCRYPTION_KEY and the
 * database with the web app under test, and is skipped unless its address is given:
 *
 *   API_V2_LIVE_URL=http://localhost:5555/v2 yarn playwright test apps/web/playwright/oauth/connect-flow.live.e2e.ts
 *
 * The flow is a dry run, so the provider is not contacted and nothing is stored.
 */
const API = process.env.API_V2_LIVE_URL;
const secret = () => process.env.CALENDSO_ENCRYPTION_KEY as string;

const base64url = (value: string) => Buffer.from(value).toString("base64url");

/** An access token as the web app's own OAuth server issues it for a third-party client. */
function accessTokenFor(userId: number): string {
  const head = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64url(
    JSON.stringify({ userId, token_type: "Access Token", scope: [], iat: Math.floor(Date.now() / 1000) })
  );
  const signature = createHmac("sha256", secret()).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${signature}`;
}

/** The `state` as the API seals it when a flow is started. */
function sealState(plain: string): string {
  const iv = randomBytes(12);
  const key = createHash("sha256").update(`oauth-state:${secret()}`).digest();
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = JSON.stringify({ s: plain, e: Date.now() + 10 * 60_000 });
  const encrypted = Buffer.concat([cipher.update(body, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url")}`;
}

test.describe("A calendar connection through API and web app", () => {
  test.skip(!API, "needs a running API, see the comment at the top of this file");
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("is completed for the account that started it and refused for another one", async ({
    page,
    users,
    browser,
  }) => {
    const starter = await users.create();
    const other = await users.create();
    const returnTo = "http://localhost:3000/event-types?connected=1";
    const state = sealState(
      JSON.stringify({
        accessToken: accessTokenFor(starter.id),
        origin: "http://localhost:3000",
        redir: returnTo,
        isDryRun: true,
      })
    );
    const providerReturn = `${API}/calendars/google/save?code=code-from-the-provider&state=${encodeURIComponent(state)}`;
    const noFollow = { maxRedirects: 0 };

    // The browser comes back from the provider. The API saves nothing and asks the web app first.
    const first = await page.request.get(providerReturn, noFollow);
    expect(first.status()).toBe(302);
    const confirmUrl = first.headers().location;
    expect(new URL(confirmUrl).pathname).toBe("/api/oauth/connect-confirm");
    expect(confirmUrl).not.toContain("code-from-the-provider");

    // Signed in as someone else: the web app names that user, and the API refuses.
    const [otherContext, otherPage] = await other.apiLoginOnNewBrowser(browser);
    const otherConfirm = await otherPage.request.get(confirmUrl, noFollow);
    expect(otherConfirm.status()).toBe(302);
    const refused = await otherPage.request.get(otherConfirm.headers().location, noFollow);
    expect(refused.status()).toBe(403);
    expect(await refused.text()).toContain("started by another account");
    await otherContext.close();

    // Signed in as the account that started the flow: the API goes on to the return address.
    await starter.apiLogin();
    const confirm = await page.request.get(confirmUrl, noFollow);
    expect(confirm.status()).toBe(302);
    const backAtApi = confirm.headers().location;
    expect(backAtApi.startsWith(`${API}/calendars/google/save?`)).toBe(true);
    const done = await page.request.get(backAtApi, noFollow);
    expect(done.status()).toBe(301);
    expect(done.headers().location).toBe(returnTo);
  });
});
