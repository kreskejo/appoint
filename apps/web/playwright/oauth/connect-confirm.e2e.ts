import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { expect } from "@playwright/test";
import { test } from "../lib/fixtures";

/**
 * The API's connect flows (calendar, video, payments) send the browser to /api/oauth/connect-confirm
 * before they save anything, and the web app states which account is signed in. This is what keeps
 * someone from connecting another person's calendar to their own account; the API's tests cover the
 * decision, these cover the web app's statement.
 */

const key = (purpose: string) =>
  createHash("sha256").update(`${purpose}:${process.env.CALENDSO_ENCRYPTION_KEY}`).digest();

/** A ticket as the API seals it. */
function sealTicket(returnUrl: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key("oauth-ticket"), iv);
  const body = JSON.stringify({
    s: JSON.stringify({ r: returnUrl, q: { code: "c", state: "s" } }),
    e: Date.now() + 60_000,
  });
  const encrypted = Buffer.concat([cipher.update(body, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url")}`;
}

/** Opens a confirmation as the API does. */
function openConfirmation(sealed: string): { u: number; h: string } {
  const raw = Buffer.from(sealed.slice(3), "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key("oauth-confirm"), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  const body = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  return JSON.parse(JSON.parse(body).s);
}

const API_CALLBACK = "http://localhost:5555/api/v2/calendars/google/save";

test.describe("Sign-in confirmation for the API's connect flows", () => {
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("names the signed-in user and sends the browser back to the callback in the ticket", async ({
    page,
    users,
  }) => {
    const user = await users.create();
    await user.apiLogin();
    const ticket = sealTicket(API_CALLBACK);

    const response = await page.request.get(`/api/oauth/connect-confirm?t=${encodeURIComponent(ticket)}`, {
      maxRedirects: 0,
    });

    expect(response.status()).toBe(302);
    const location = new URL(response.headers().location);
    expect(`${location.origin}${location.pathname}`).toBe(API_CALLBACK);
    expect(location.searchParams.get("t")).toBe(ticket);
    const confirmation = openConfirmation(location.searchParams.get("confirm") ?? "");
    expect(confirmation.u).toBe(user.id);
    expect(confirmation.h).toBe(createHash("sha256").update(ticket).digest("base64url"));
  });

  test("asks a visitor who is not signed in to sign in, and confirms nothing", async ({ page }) => {
    const ticket = sealTicket(API_CALLBACK);

    const response = await page.request.get(`/api/oauth/connect-confirm?t=${encodeURIComponent(ticket)}`, {
      maxRedirects: 0,
    });

    expect(response.status()).toBe(302);
    const location = new URL(response.headers().location);
    expect(location.pathname).toBe("/auth/login");
    expect(location.searchParams.get("confirm")).toBeNull();
    const back = new URL(location.searchParams.get("callbackUrl") ?? "");
    expect(back.pathname).toBe("/api/oauth/connect-confirm");
    expect(back.searchParams.get("t")).toBe(ticket);
  });

  test("redirects nowhere for a ticket the API did not seal", async ({ page, users }) => {
    const user = await users.create();
    await user.apiLogin();

    for (const ticket of ["", "v1.AAAA", "https://evil.example/"]) {
      const response = await page.request.get(`/api/oauth/connect-confirm?t=${encodeURIComponent(ticket)}`, {
        maxRedirects: 0,
      });
      expect(response.status()).toBe(400);
      expect(response.headers().location).toBeUndefined();
    }
  });
});
