import prisma from "@calcom/prisma";
import { expect } from "@playwright/test";
import { test } from "./lib/fixtures";
import { bookTimeSlot, selectFirstAvailableTimeSlotNextMonth } from "./lib/testUtils";

/**
 * After a booking the page sends the browser to the event type's success redirect URL with
 * `location.href`. A `javascript:` URL there would run as script in this application's origin, in
 * the browser of whoever books. The owner of an event type must not be able to store such a URL,
 * and a value that is already stored must not be followed.
 */

const SCRIPT_URL = "javascript:window.__scriptRan=true;void 0";

test.describe("The success redirect URL of an event type cannot run script", () => {
  test.afterEach(async ({ users }) => {
    await users.deleteAll();
  });

  test("the owner cannot save a javascript: URL", async ({ page, users }) => {
    const user = await users.create();
    const eventType = user.eventTypes[0];
    await user.apiLogin();

    const response = await page.request.post("/api/trpc/eventTypesHeavy/update?batch=1", {
      data: { 0: { json: { id: eventType.id, successRedirectUrl: SCRIPT_URL } } },
    });

    expect(response.status(), (await response.text()).slice(0, 300)).toBe(400);
    const stored = await prisma.eventType.findUniqueOrThrow({ where: { id: eventType.id } });
    expect(stored.successRedirectUrl).toBeNull();

    // The same call with an ordinary URL goes through, so the 400 above is about the scheme.
    const accepted = await page.request.post("/api/trpc/eventTypesHeavy/update?batch=1", {
      data: { 0: { json: { id: eventType.id, successRedirectUrl: "https://example.com/thanks" } } },
    });
    expect(accepted.status(), (await accepted.text()).slice(0, 300)).toBe(200);
  });

  test("a javascript: URL that is already stored is not followed after booking", async ({ page, users }) => {
    const user = await users.create();
    const eventType = user.eventTypes[0];
    await prisma.eventType.update({
      where: { id: eventType.id },
      data: { successRedirectUrl: SCRIPT_URL },
    });

    await page.goto(`/${user.username}/${eventType.slug}`);
    await selectFirstAvailableTimeSlotNextMonth(page);
    await bookTimeSlot(page);

    await expect(page.getByTestId("success-page")).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __scriptRan?: boolean }).__scriptRan)).toBeUndefined();
  });
});
