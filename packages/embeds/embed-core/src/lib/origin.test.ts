import { describe, expect, it } from "vitest";

import { getHttpOrigin, isExpectedMessageOrigin, isSameOriginAsAny } from "./origin";

describe("getHttpOrigin", () => {
  it("returns the origin of http(s) URLs", () => {
    expect(getHttpOrigin("https://app.example.org/some/path?x=1")).toBe("https://app.example.org");
    expect(getHttpOrigin("http://localhost:3000")).toBe("http://localhost:3000");
  });

  it("refuses everything that is not an absolute http(s) URL", () => {
    // M1: this value reached iframe.src through Cal("init", { origin })
    expect(getHttpOrigin("javascript:alert(document.domain)//")).toBeNull();
    expect(getHttpOrigin("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(getHttpOrigin("//evil.example")).toBeNull();
    expect(getHttpOrigin("/relative")).toBeNull();
    expect(getHttpOrigin("")).toBeNull();
    expect(getHttpOrigin(undefined)).toBeNull();
    expect(getHttpOrigin({})).toBeNull();
  });

  it("refuses URLs with credentials", () => {
    expect(getHttpOrigin("https://app.example.org@evil.example/")).toBeNull();
    expect(getHttpOrigin("https://user:pass@app.example.org/")).toBeNull();
  });
});

describe("isSameOriginAsAny", () => {
  const allowed = ["https://victim.co.uk", "https://cdn.victim.co.uk/embed/embed.js"];

  it("accepts the configured origins", () => {
    expect(isSameOriginAsAny("https://victim.co.uk/embed/embed.js", allowed)).toBe(true);
    expect(isSameOriginAsAny("https://cdn.victim.co.uk/x.js", allowed)).toBe(true);
  });

  it("refuses hosts that merely share labels with a configured host (M2)", () => {
    expect(isSameOriginAsAny("https://evil.co.uk/x.js", allowed)).toBe(false);
    expect(isSameOriginAsAny("https://sub.victim.co.uk/x.js", allowed)).toBe(false);
    expect(isSameOriginAsAny("https://victim.co.uk.evil.example/x.js", allowed)).toBe(false);
    expect(isSameOriginAsAny("https://victim.co.uk@evil.example/x.js", allowed)).toBe(false);
  });

  it("refuses loopback, other ports and other schemes (M2)", () => {
    expect(isSameOriginAsAny("http://localhost:1/x.js", allowed)).toBe(false);
    expect(isSameOriginAsAny("http://127.0.0.1:9/x.js", allowed)).toBe(false);
    expect(isSameOriginAsAny("https://victim.co.uk:8443/x.js", allowed)).toBe(false);
    expect(isSameOriginAsAny("http://victim.co.uk/x.js", allowed)).toBe(false);
    expect(isSameOriginAsAny("javascript:alert(1)", allowed)).toBe(false);
  });

  it("lets a local development instance load from its own origin only", () => {
    const dev = ["http://localhost:3000", "http://localhost:3000/embed/embed.js"];
    expect(isSameOriginAsAny("http://localhost:3000/embed/embed.js", dev)).toBe(true);
    expect(isSameOriginAsAny("http://localhost:1/x.js", dev)).toBe(false);
    expect(isSameOriginAsAny("http://127.0.0.1:3000/x.js", dev)).toBe(false);
  });
});

describe("isExpectedMessageOrigin", () => {
  it("accepts the exact origin", () => {
    expect(
      isExpectedMessageOrigin({
        actualOrigin: "https://app.example.org",
        expectedOrigin: "https://app.example.org",
      })
    ).toBe(true);
  });

  it("accepts an http -> https upgrade of the same host", () => {
    expect(
      isExpectedMessageOrigin({
        actualOrigin: "https://app.example.org",
        expectedOrigin: "http://app.example.org",
      })
    ).toBe(true);
  });

  it("refuses everything else", () => {
    const expectedOrigin = "https://app.example.org";
    expect(isExpectedMessageOrigin({ actualOrigin: "https://evil.example", expectedOrigin })).toBe(false);
    expect(isExpectedMessageOrigin({ actualOrigin: "http://app.example.org", expectedOrigin })).toBe(false);
    expect(isExpectedMessageOrigin({ actualOrigin: "https://app.example.org:8443", expectedOrigin })).toBe(
      false
    );
    expect(isExpectedMessageOrigin({ actualOrigin: "https://x.app.example.org", expectedOrigin })).toBe(
      false
    );
    expect(isExpectedMessageOrigin({ actualOrigin: "null", expectedOrigin })).toBe(false);
    expect(isExpectedMessageOrigin({ actualOrigin: "", expectedOrigin })).toBe(false);
    expect(isExpectedMessageOrigin({ actualOrigin: "https://app.example.org", expectedOrigin: null })).toBe(
      false
    );
  });
});
