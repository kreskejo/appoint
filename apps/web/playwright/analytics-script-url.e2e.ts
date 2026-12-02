import prisma from "@calcom/prisma";
import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";

/**
 * Analytics apps put a script on the public booking page, and for some of them a field of the event
 * type names where that script comes from. Whoever owns an event type must not be able to point such
 * a field at a script of their own: it would run in this application for every visitor of the page.
 */

type Probe = { __probe?: string };
const probeUrl = (marker: string) => `data:application/javascript,window.__probe='${marker}'`;

test.describe("An analytics app cannot load a script from an address the owner chose freely", () => {
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("the owner cannot save a data: URL or a foreign host as script address", async ({ page, users }) => {
    const user = await users.create();
    const eventType = user.eventTypes[0];
    await user.apiLogin();

    const update = (apps: Record<string, unknown>) =>
      page.request.post("/api/trpc/eventTypesHeavy/update?batch=1", {
        data: { 0: { json: { id: eventType.id, metadata: { apps } } } },
      });

    for (const apps of [
      { plausible: { enabled: true, PLAUSIBLE_URL: probeUrl("plausible"), trackingId: "x" } },
      { umami: { enabled: true, SCRIPT_URL: probeUrl("umami"), SITE_ID: "x" } },
      { plausible: { enabled: true, PLAUSIBLE_URL: "https://evil.example/script.js", trackingId: "x" } },
    ]) {
      const response = await update(apps);
      expect(response.status(), (await response.text()).slice(0, 300)).toBe(400);
    }
    const stored = await prisma.eventType.findUniqueOrThrow({ where: { id: eventType.id } });
    expect(JSON.stringify(stored.metadata ?? {})).not.toContain("__probe");

    // The vendor's own address goes through, so the refusals above are about the address.
    const accepted = await update({
      plausible: { enabled: true, PLAUSIBLE_URL: "https://plausible.io/js/script.js", trackingId: "x" },
    });
    expect(accepted.status(), (await accepted.text()).slice(0, 300)).toBe(200);
  });

  test("an address that is already stored loads no script on the booking page", async ({ page, users }) => {
    const user = await users.create();
    const eventType = user.eventTypes[0];
    // Written past the handler, as it would be in a database that held the value before the check existed.
    await prisma.eventType.update({
      where: { id: eventType.id },
      data: {
        metadata: {
          apps: {
            plausible: { enabled: true, PLAUSIBLE_URL: probeUrl("plausible"), trackingId: "x" },
            umami: { enabled: true, SCRIPT_URL: probeUrl("umami"), SITE_ID: "x" },
          },
        },
      },
    });

    await page.goto(`/${user.username}/${eventType.slug}`);
    await expect(page.getByTestId("day").first()).toBeVisible();

    expect(await page.evaluate(() => (window as unknown as Probe).__probe)).toBeUndefined();
    expect(await page.locator('script[src^="data:"]').count()).toBe(0);
    expect(await page.locator('[data-testid^="cal-analytics-app-"]').count()).toBe(0);
  });

  test("the vendor's script is still put on the booking page", async ({ page, users }) => {
    const user = await users.create();
    const eventType = user.eventTypes[0];
    await prisma.eventType.update({
      where: { id: eventType.id },
      data: {
        metadata: {
          apps: {
            plausible: { enabled: true, PLAUSIBLE_URL: "https://plausible.io/js/script.js", trackingId: "x" },
          },
        },
      },
    });
    // The vendor is not contacted from the test run.
    await page.route("https://plausible.io/**", (route) =>
      route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
    );

    await page.goto(`/${user.username}/${eventType.slug}`);

    await expect(page.locator('script[src="https://plausible.io/js/script.js"]')).toHaveCount(1);
  });
});
