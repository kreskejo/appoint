import { describe, expect, it } from "vitest";

import { updateHandler } from "./update.handler";

/**
 * API v2 calls the handler directly, so the input schema of the tRPC route is not in front of it.
 * The handler itself has to refuse URLs the browser would run as script.
 */
describe("update.handler called without the input schema", () => {
  const untouchedPrisma = new Proxy(
    {},
    {
      get() {
        throw new Error("the database was reached");
      },
    }
  );

  const call = (input: Record<string, unknown>) =>
    updateHandler({
      ctx: { user: { id: 1 }, prisma: untouchedPrisma } as never,
      input: { id: 1, ...input } as never,
    });

  it("refuses a javascript: success redirect URL before it reads or writes anything", async () => {
    await expect(call({ successRedirectUrl: "javascript:alert(document.domain)" })).rejects.toThrow(
      "successRedirectUrl must be an http or https URL"
    );
  });

  it("refuses a javascript: exit URL of the video call settings", async () => {
    await expect(call({ calVideoSettings: { redirectUrlOnExit: "java\tscript:alert(1)" } })).rejects.toThrow(
      "redirectUrlOnExit must be an http or https URL"
    );
  });

  it("lets an https URL through to the database", async () => {
    await expect(call({ successRedirectUrl: "https://example.com/thanks" })).rejects.toThrow(
      "the database was reached"
    );
  });
});
