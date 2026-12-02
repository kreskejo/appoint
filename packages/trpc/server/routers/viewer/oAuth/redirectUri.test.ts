import { describe, expect, it } from "vitest";

import { ZCreateClientInputSchema } from "./createClient.schema";
import { ZSubmitClientInputSchema } from "./submitClientForReview.schema";
import { ZUpdateClientInputSchema } from "./updateClient.schema";

/**
 * The consent page sends the browser to the client's redirect URI with `location.href`, also when
 * the user declines. A `javascript:` redirect URI would run in the application's origin.
 */
const base = { name: "Client", purpose: "Testing" };
const SCRIPT_URIS = ["javascript:alert(document.domain)//", "java\tscript:alert(1)", "data:text/html,x"];

describe("OAuth client redirect URI", () => {
  it.each(SCRIPT_URIS)("create rejects %j", (redirectUri) => {
    expect(ZCreateClientInputSchema.safeParse({ ...base, redirectUri }).success).toBe(false);
  });

  it.each(SCRIPT_URIS)("submit for review rejects %j", (redirectUri) => {
    expect(ZSubmitClientInputSchema.safeParse({ ...base, redirectUri }).success).toBe(false);
  });

  it.each(SCRIPT_URIS)("update rejects %j", (redirectUri) => {
    expect(ZUpdateClientInputSchema.safeParse({ clientId: "abc", redirectUri }).success).toBe(false);
  });

  it.each(["https://example.com/callback", "http://127.0.0.1:8080/cb", "myapp://callback"])(
    "all three accept %s",
    (redirectUri) => {
      expect(ZCreateClientInputSchema.safeParse({ ...base, redirectUri }).success).toBe(true);
      expect(ZSubmitClientInputSchema.safeParse({ ...base, redirectUri }).success).toBe(true);
      expect(ZUpdateClientInputSchema.safeParse({ clientId: "abc", redirectUri }).success).toBe(true);
    }
  );

  it.each(["javascript:alert(1)", "ftp://example.com"])("rejects %j as website URL", (websiteUrl) => {
    const redirectUri = "https://example.com/callback";
    expect(ZCreateClientInputSchema.safeParse({ ...base, redirectUri, websiteUrl }).success).toBe(false);
    expect(ZSubmitClientInputSchema.safeParse({ ...base, redirectUri, websiteUrl }).success).toBe(false);
    expect(ZUpdateClientInputSchema.safeParse({ clientId: "abc", websiteUrl }).success).toBe(false);
  });
});
