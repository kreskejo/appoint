import { afterEach, describe, expect, it, vi } from "vitest";

import { createHandler } from "./create.handler";
import { updateHandler } from "./update.handler";

/**
 * An analytics app loads a script on the public booking page from an address in the event type's
 * metadata. API v2 calls these handlers directly, so the refusal has to sit in the handlers.
 */
describe("event type handlers and the script address of analytics apps", () => {
  const untouchedPrisma = new Proxy(
    {},
    {
      get() {
        throw new Error("the database was reached");
      },
    }
  );

  const update = (apps: Record<string, unknown>) =>
    updateHandler({
      ctx: { user: { id: 1 }, prisma: untouchedPrisma } as never,
      input: { id: 1, metadata: { apps } } as never,
    });

  const create = (apps: Record<string, unknown>) =>
    createHandler({
      ctx: { user: { id: 1, metadata: {} }, prisma: untouchedPrisma } as never,
      input: { title: "t", slug: "t", length: 15, metadata: { apps } } as never,
    });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["plausible", { enabled: true, PLAUSIBLE_URL: "data:application/javascript,window.__probe=1" }, "plausible.PLAUSIBLE_URL"],
    ["umami", { enabled: true, SCRIPT_URL: "data:application/javascript,window.__probe=1" }, "umami.SCRIPT_URL"],
    ["databuddy", { DATABUDDY_SCRIPT_URL: "https://evil.example/x.js" }, "databuddy.DATABUDDY_SCRIPT_URL"],
    ["matomo", { MATOMO_URL: "https://evil.example" }, "matomo.MATOMO_URL"],
    ["posthog", { API_HOST: "https://evil.example" }, "posthog.API_HOST"],
  ])("update refuses %s with a script address outside the allowed origins", async (appId, appData, field) => {
    await expect(update({ [appId]: appData })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining(field),
    });
  });

  it("create refuses it as well, before anything is written", async () => {
    await expect(
      create({ plausible: { enabled: true, PLAUSIBLE_URL: "data:application/javascript,1" } })
    ).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("plausible.PLAUSIBLE_URL") });
  });

  it("update lets the vendor's address and unrelated apps through to the database", async () => {
    await expect(
      update({
        plausible: { enabled: true, PLAUSIBLE_URL: "https://plausible.io/js/script.js", trackingId: "example.com" },
        gtm: { enabled: true, trackingId: "GTM-123" },
        matomo: { enabled: false, MATOMO_URL: "", SITE_ID: "" },
      })
    ).rejects.toThrow("the database was reached");
  });

  it("update lets a self-hosted address through once the operator allowed its origin", async () => {
    vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS", "https://matomo.example.org");

    await expect(update({ matomo: { MATOMO_URL: "https://matomo.example.org", SITE_ID: "1" } })).rejects.toThrow(
      "the database was reached"
    );
  });
});
