import prisma from "@calcom/prisma";
import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";

/**
 * Analytics apps write a value of the event type (a tracking id) into an inline script on the public
 * booking page (GHSA-vgj7-76cw-h6f8). The value must stay a string inside that script: whoever owns an
 * event type must not be able to run a script of their own for every visitor through it.
 */

type Probe = { __probe?: string; dataLayer?: unknown[]; fbq?: { queue?: unknown[] } };

// The Meta Pixel app is used here because it takes any text as its id. The GA4 app, which this test used
// before, only accepts Google tag ids since then and writes no script at all for the values below (see the
// last test).
const INLINE_TEMPLATE = "fbq('init','{TRACKING_ID}');";

const payloads = [
  { name: "a quote that would end the string", value: "1');window.__probe='quote';//" },
  { name: "a backslash before the quote", value: "1\\');window.__probe='backslash';//" },
  { name: "a closing script tag", value: "1</script><script>window.__probe='tag'</script>" },
  { name: "a line break", value: "1'\nwindow.__probe='newline'//" },
];

test.describe("A tracking id cannot leave the inline script of an analytics app", () => {
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("the first value does run when it is written into the script unescaped", async ({ page }) => {
    // Shows that the values below are working attacks on this template, so that the tests after this one
    // pass because of the escaping and not because the values are harmless.
    await page.goto("/auth/login");
    const probe = await page.evaluate(
      ([template, value]) => {
        const fbq = () => undefined;
        new Function("fbq", template.replace("{TRACKING_ID}", value))(fbq);
        return (window as unknown as Probe).__probe;
      },
      [INLINE_TEMPLATE, payloads[0].value]
    );
    expect(probe).toBe("quote");
  });

  for (const payload of payloads) {
    test(`with ${payload.name}`, async ({ page, users }) => {
      const user = await users.create();
      const eventType = user.eventTypes[0];
      // Written past the handler: the page must hold whatever the database holds.
      await prisma.eventType.update({
        where: { id: eventType.id },
        data: { metadata: { apps: { metapixel: { enabled: true, trackingId: payload.value } } } },
      });
      // The vendor is not contacted from the test run.
      await page.route("https://connect.facebook.net/**", (route) =>
        route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
      );
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));

      await page.goto(`/${user.username}/${eventType.slug}`);
      await expect(page.getByTestId("day").first()).toBeVisible();

      // The inline script ran, and the value arrived in it as the string it is.
      await expect
        .poll(() =>
          page.evaluate(() =>
            ((window as unknown as Probe).fbq?.queue ?? [])
              .map((entry) => Array.from(entry as ArrayLike<unknown>))
              .filter((entry) => entry[0] === "init")
              .map((entry) => entry[1])
          )
        )
        .toEqual([payload.value]);
      expect(await page.evaluate(() => (window as unknown as Probe).__probe)).toBeUndefined();
      expect(pageErrors).toEqual([]);
    });
  }

  test("the GA4 app writes no script for an id that is not a Google tag id", async ({ page, users }) => {
    // gtag.js is served for whatever id its address names, and for a GTM- id that is a tag manager
    // container: the script of whoever owns it. The GA4 app therefore takes Google tag ids only.
    const user = await users.create();
    const eventType = user.eventTypes[0];
    await prisma.eventType.update({
      where: { id: eventType.id },
      data: { metadata: { apps: { ga4: { enabled: true, trackingId: "GTM-ABC1234" } } } },
    });
    const vendorRequests: string[] = [];
    await page.route("https://www.googletagmanager.com/**", (route) => {
      vendorRequests.push(route.request().url());
      return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
    });

    await page.goto(`/${user.username}/${eventType.slug}`);
    await expect(page.getByTestId("day").first()).toBeVisible();

    expect(vendorRequests).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as Probe).dataLayer)).toBeUndefined();
  });
});
