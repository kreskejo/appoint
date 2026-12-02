import { describe, expect, it } from "vitest";

import { assertRedirectUrlsAreHttp } from "./assertRedirectUrlsAreHttp";

describe("assertRedirectUrlsAreHttp", () => {
  it.each(["javascript:alert(1)", "java\tscript:alert(1)", "data:text/html,x", "ftp://example.com", "/relative", 42])(
    "refuses %j",
    (value) => {
      expect(() => assertRedirectUrlsAreHttp({ successRedirectUrl: value })).toThrow(
        "successRedirectUrl must be an http or https URL"
      );
    }
  );

  it("names the field that is wrong", () => {
    expect(() =>
      assertRedirectUrlsAreHttp({ successRedirectUrl: "https://example.com", redirectUrlOnExit: "javascript:1" })
    ).toThrow("redirectUrlOnExit must be an http or https URL");
  });

  it("allows http(s) URLs and values that clear the setting", () => {
    expect(() =>
      assertRedirectUrlsAreHttp({ a: "https://example.com/x", b: "http://localhost:3000", c: "", d: null, e: undefined })
    ).not.toThrow();
  });
});
