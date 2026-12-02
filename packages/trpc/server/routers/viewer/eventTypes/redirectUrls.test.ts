import { describe, expect, it } from "vitest";

import { ZUpdateInputSchema } from "./types";

/**
 * Both fields are later assigned to `location.href` in the browser of whoever books or leaves a
 * video call. A `javascript:` URL there runs as script in the application's origin.
 */
const SCRIPT_URLS = ["javascript:alert(document.domain)", "java\tscript:alert(1)", "data:text/html,<script>1</script>"];

describe("event type update: URLs that the browser navigates to", () => {
  it.each(SCRIPT_URLS)("rejects %j as successRedirectUrl", (url) => {
    expect(ZUpdateInputSchema.safeParse({ id: 1, successRedirectUrl: url }).success).toBe(false);
  });

  it.each(SCRIPT_URLS)("rejects %j as redirectUrlOnExit", (url) => {
    const result = ZUpdateInputSchema.safeParse({ id: 1, calVideoSettings: { redirectUrlOnExit: url } });
    expect(result.success).toBe(false);
  });

  it("accepts http and https URLs, and clearing the value", () => {
    for (const value of ["https://example.com/thanks?a=b", "http://localhost:3000/done", "", null]) {
      expect(ZUpdateInputSchema.safeParse({ id: 1, successRedirectUrl: value }).success).toBe(true);
    }
    for (const value of ["https://example.com/bye", null, undefined]) {
      const result = ZUpdateInputSchema.safeParse({ id: 1, calVideoSettings: { redirectUrlOnExit: value } });
      expect(result.success).toBe(true);
    }
  });
});
