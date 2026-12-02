import type { NextApiRequest } from "next";
import { afterEach, describe, expect, it, vi } from "vitest";
import getIP, { getIPFromHeaders, getIpRateLimitBucket, parseIpFromHeaders } from "./getIP";

describe("parseIpFromHeaders", () => {
  it("takes the leftmost IP from a comma-joined string", () => {
    expect(parseIpFromHeaders("1.1.1.1, 2.2.2.2")).toBe("1.1.1.1");
  });
  it("splits the first element of an array header that itself holds a list", () => {
    expect(parseIpFromHeaders(["1.1.1.1, 2.2.2.2", "3.3.3.3"])).toBe("1.1.1.1");
  });
  it("trims surrounding whitespace", () => {
    expect(parseIpFromHeaders("  9.9.9.9 ")).toBe("9.9.9.9");
  });
  it("returns empty string for empty input", () => {
    expect(parseIpFromHeaders("")).toBe("");
    expect(parseIpFromHeaders([])).toBe("");
  });
});

describe("getIP", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const request = (headers: Record<string, string>) => new Request("http://localhost/api", { headers });

  it("ignores client-address headers that any client can send", () => {
    // Next.js fills x-forwarded-for with the socket address when the client sent none.
    const base = { "x-forwarded-for": "198.51.100.7" };

    expect(getIP(request({ ...base, "cf-connecting-ip": "6.6.6.6" }))).toBe("198.51.100.7");
    expect(getIP(request({ ...base, "true-client-ip": "6.6.6.6" }))).toBe("198.51.100.7");
    expect(getIP(request({ ...base, "x-real-ip": "6.6.6.6" }))).toBe("198.51.100.7");
  });

  it("takes the entry the nearest proxy appended, not what the client put in front", () => {
    expect(getIP(request({ "x-forwarded-for": "1.2.3.4, 198.51.100.7" }))).toBe("198.51.100.7");
    expect(getIP(request({ "x-forwarded-for": "1.2.3.4,5.6.7.8 , 198.51.100.7" }))).toBe("198.51.100.7");
  });

  it("gives a client that rotates a spoofed entry the same address every time", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      seen.add(
        getIP(request({ "x-forwarded-for": `10.0.0.${i}, 198.51.100.7`, "cf-connecting-ip": `10.1.0.${i}` }))
      );
    }
    expect(Array.from(seen)).toEqual(["198.51.100.7"]);
  });

  it("counts WEB_TRUST_PROXY_HOPS entries from the right", () => {
    vi.stubEnv("WEB_TRUST_PROXY_HOPS", "2");

    // client-supplied, client as seen by the CDN, CDN as seen by the local proxy
    expect(getIP(request({ "x-forwarded-for": "1.2.3.4, 203.0.113.9, 172.68.0.1" }))).toBe("203.0.113.9");
    // shorter list than configured: the leftmost entry is as far as the chain goes
    expect(getIP(request({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("falls back to one hop for an invalid WEB_TRUST_PROXY_HOPS", () => {
    for (const value of ["0", "-1", "abc", ""]) {
      vi.stubEnv("WEB_TRUST_PROXY_HOPS", value);
      expect(getIP(request({ "x-forwarded-for": "1.2.3.4, 198.51.100.7" }))).toBe("198.51.100.7");
    }
  });

  it("uses the header named in WEB_CLIENT_IP_HEADER, and only that one", () => {
    vi.stubEnv("WEB_CLIENT_IP_HEADER", "CF-Connecting-IP");

    expect(
      getIP(
        request({
          "cf-connecting-ip": "203.0.113.9",
          "true-client-ip": "6.6.6.6",
          "x-forwarded-for": "1.2.3.4, 172.68.0.1",
        })
      )
    ).toBe("203.0.113.9");
    // header missing: back to x-forwarded-for
    expect(getIP(request({ "x-forwarded-for": "1.2.3.4, 172.68.0.1" }))).toBe("172.68.0.1");
  });

  it("reads Node requests: joined header arrays and the socket address", () => {
    const withHeader = {
      headers: { "x-forwarded-for": ["1.2.3.4", "198.51.100.7"], "x-real-ip": "6.6.6.6" },
      socket: { remoteAddress: "10.0.0.1" },
    } as unknown as NextApiRequest;
    const withoutHeader = {
      headers: { "x-real-ip": "6.6.6.6" },
      socket: { remoteAddress: "::ffff:198.51.100.7" },
    } as unknown as NextApiRequest;

    expect(getIP(withHeader)).toBe("198.51.100.7");
    expect(getIP(withoutHeader)).toBe("198.51.100.7");
    expect(getIPFromHeaders({})).toBe("127.0.0.1");
  });
});

describe("getIpRateLimitBucket", () => {
  it("keeps IPv4 addresses and groups IPv6 addresses by /64", () => {
    expect(getIpRateLimitBucket("198.51.100.7")).toBe("198.51.100.7");
    expect(getIpRateLimitBucket("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(getIpRateLimitBucket("2001:0db8:0001:0002::1")).toBe("2001:db8:1:2::/64");
    expect(getIpRateLimitBucket("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(getIpRateLimitBucket("::1")).toBe("0:0:0:0::/64");
  });
});
