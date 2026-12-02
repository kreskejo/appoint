// @vitest-environment node
import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const constants = vi.hoisted(() => ({ IS_SELF_HOSTED: true, IS_PRODUCTION: false }));
vi.mock("@calcom/lib/constants", () => constants);

// Loopback stands in for both sides in the end-to-end tests: with this switch on, 127.0.0.1 plays a
// public host and 127.0.0.2 an internal one. Off (the default), the real rules apply.
const policy = vi.hoisted(() => ({ loopbackStandIn: false }));
vi.mock("./ssrfProtection", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./ssrfProtection")>();
  return {
    ...actual,
    isAddressAllowedForOutboundRequest: (address: string, hostname?: string) =>
      policy.loopbackStandIn
        ? address === "127.0.0.1"
        : actual.isAddressAllowedForOutboundRequest(address, hostname),
    validateUrlForSSRFSync: (url: string) =>
      policy.loopbackStandIn && new URL(url).hostname !== "127.0.0.2"
        ? { isValid: true }
        : actual.validateUrlForSSRFSync(url),
  };
});

import {
  SAFE_FETCH_TEST_TRANSPORT_KEY,
  SsrfBlockedError,
  SsrfGuardedHttpAgent,
  SsrfGuardedHttpsAgent,
  assertHostLiteralAllowed,
  createSsrfGuardedLookup,
  safeFetch,
} from "./ssrfSafeFetch";

type Hit = { method: string; url: string; headers: http.IncomingHttpHeaders; body: string };

function startServer(
  host: string,
  handler: (req: http.IncomingMessage, res: http.ServerResponse, hit: Hit) => void
) {
  const hits: Hit[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const hit = {
        method: req.method ?? "",
        url: req.url ?? "",
        headers: req.headers,
        body: Buffer.concat(chunks).toString(),
      };
      hits.push(hit);
      handler(req, res, hit);
    });
  });
  return new Promise<{ port: number; hits: Hit[]; close: () => Promise<void> }>((resolve) => {
    server.listen(0, host, () => {
      resolve({
        port: (server.address() as AddressInfo).port,
        hits,
        close: () =>
          new Promise<void>((done) => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

type FakeAnswer = { address: string; family: number }[] | Error;
/** A resolver under the attacker's control: every call takes the next answer from the list. */
function fakeResolver(answers: Record<string, FakeAnswer[]>) {
  const calls: string[] = [];
  const lookup = (
    hostname: string,
    _options: unknown,
    callback: (err: NodeJS.ErrnoException | null, addresses: { address: string; family: number }[]) => void
  ) => {
    calls.push(hostname);
    const list = answers[hostname] ?? [new Error(`ENOTFOUND ${hostname}`)];
    const answer = list.length > 1 ? (list.shift() as FakeAnswer) : list[0];
    if (answer instanceof Error) callback(answer, []);
    else callback(null, answer);
  };
  return { lookup, calls };
}

function agentsFor(resolver: ReturnType<typeof fakeResolver>) {
  const lookup = createSsrfGuardedLookup(resolver.lookup);
  return {
    httpAgent: new SsrfGuardedHttpAgent({ keepAlive: false }, lookup),
    httpsAgent: new SsrfGuardedHttpsAgent({ keepAlive: false }, lookup),
  };
}

const lookupOnce = (lookup: ReturnType<typeof createSsrfGuardedLookup>, hostname: string, all = true) =>
  new Promise<unknown>((resolve, reject) => {
    (
      lookup as unknown as (
        h: string,
        o: object,
        cb: (e: Error | null, a: unknown, f?: number) => void
      ) => void
    )(hostname, { all }, (err, addresses, family) =>
      err ? reject(err) : resolve(all ? addresses : { address: addresses, family })
    );
  });

let savedTransport: unknown;
beforeAll(() => {
  // The shared test setup routes safeFetch through the mocked global fetch. These tests are about the
  // real transport.
  savedTransport = (globalThis as unknown as Record<symbol, unknown>)[SAFE_FETCH_TEST_TRANSPORT_KEY];
  delete (globalThis as unknown as Record<symbol, unknown>)[SAFE_FETCH_TEST_TRANSPORT_KEY];
});
afterAll(() => {
  if (savedTransport)
    (globalThis as unknown as Record<symbol, unknown>)[SAFE_FETCH_TEST_TRANSPORT_KEY] = savedTransport;
});

beforeEach(() => {
  constants.IS_SELF_HOSTED = true;
  policy.loopbackStandIn = false;
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("address rules (isPrivateIP)", () => {
  it.each([
    ["loopback", "127.0.0.1"],
    ["loopback, other host part", "127.8.9.10"],
    ["private 10/8", "10.13.37.91"],
    ["private 172.16/12", "172.20.1.1"],
    ["private 192.168/16", "192.168.1.1"],
    ["link-local / metadata", "169.254.169.254"],
    ["CGNAT", "100.64.0.80"],
    ["unspecified", "0.0.0.0"],
    ["multicast", "224.0.0.1"],
    ["broadcast", "255.255.255.255"],
    ["reserved 240/4", "240.0.0.1"],
    ["benchmarking", "198.18.0.1"],
    ["IETF protocol assignments", "192.0.0.192"],
    ["IPv6 loopback", "::1"],
    ["IPv6 unspecified", "::"],
    ["IPv6 link-local", "fe80::1"],
    ["IPv6 unique local", "fd7a:115c:a1e0::50"],
    ["IPv6 multicast", "ff02::1"],
    ["IPv6 documentation", "2001:db8::1"],
    ["IPv6 site-local (deprecated)", "fec0::1"],
    ["Teredo", "2001::1"],
    ["IPv4-mapped loopback", "::ffff:127.0.0.1"],
    ["IPv4-mapped loopback, hex form", "::ffff:7f00:1"],
    ["IPv4-mapped metadata", "::ffff:169.254.169.254"],
    ["IPv4-compatible loopback", "::127.0.0.1"],
    ["IPv4-compatible loopback, hex form", "::7f00:1"],
    ["NAT64 to loopback", "64:ff9b::7f00:1"],
    ["NAT64 to metadata", "64:ff9b::a9fe:a9fe"],
    ["6to4 to loopback", "2002:7f00:1::"],
    ["6to4 to private", "2002:0a00:0001::1"],
    ["bracketed literal", "[::1]"],
    ["not an address", "example.com"],
  ])("refuses %s (%s)", async (_label, address) => {
    const { isPrivateIP } = await import("./ssrfProtection");
    expect(isPrivateIP(address)).toBe(true);
  });

  it.each([
    ["public IPv4", "93.184.216.34"],
    ["public IPv4", "1.1.1.1"],
    ["public IPv6", "2606:4700:4700::1111"],
    ["IPv4-mapped public", "::ffff:8.8.8.8"],
    ["NAT64 to a public address", "64:ff9b::808:808"],
    ["6to4 of a public address", "2002:0808:0808::1"],
  ])("allows %s (%s)", async (_label, address) => {
    const { isPrivateIP } = await import("./ssrfProtection");
    expect(isPrivateIP(address)).toBe(false);
  });
});

describe("guarded lookup", () => {
  it("hands back the checked addresses of a public host", async () => {
    const resolver = fakeResolver({ "public.test": [[{ address: "93.184.216.34", family: 4 }]] });
    const lookup = createSsrfGuardedLookup(resolver.lookup);
    await expect(lookupOnce(lookup, "public.test")).resolves.toEqual([
      { address: "93.184.216.34", family: 4 },
    ]);
    await expect(lookupOnce(lookup, "public.test", false)).resolves.toEqual({
      address: "93.184.216.34",
      family: 4,
    });
  });

  it.each([
    "10.0.0.5",
    "127.0.0.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fd00::1",
    "fe80::1",
    "64:ff9b::7f00:1",
  ])("refuses a host that resolves to %s", async (address) => {
    const resolver = fakeResolver({ "evil.test": [[{ address, family: address.includes(":") ? 6 : 4 }]] });
    await expect(lookupOnce(createSsrfGuardedLookup(resolver.lookup), "evil.test")).rejects.toBeInstanceOf(
      SsrfBlockedError
    );
  });

  it("refuses when only one of several answers is internal", async () => {
    const resolver = fakeResolver({
      "mixed.test": [
        [
          { address: "93.184.216.34", family: 4 },
          { address: "10.0.0.5", family: 4 },
        ],
      ],
    });
    await expect(lookupOnce(createSsrfGuardedLookup(resolver.lookup), "mixed.test")).rejects.toBeInstanceOf(
      SsrfBlockedError
    );
  });

  it("fails closed when the name does not resolve or resolves to nothing", async () => {
    const resolver = fakeResolver({ "empty.test": [[]] });
    const lookup = createSsrfGuardedLookup(resolver.lookup);
    await expect(lookupOnce(lookup, "empty.test")).rejects.toBeInstanceOf(SsrfBlockedError);
    await expect(lookupOnce(lookup, "missing.test")).rejects.toThrow("ENOTFOUND");
  });

  it("allows private addresses only when a self-hosted operator opted in, and never the metadata service", async () => {
    const resolver = fakeResolver({
      "intranet.test": [[{ address: "10.0.0.5", family: 4 }]],
      "meta.test": [[{ address: "169.254.169.254", family: 4 }]],
      "meta6.test": [[{ address: "::ffff:169.254.169.254", family: 6 }]],
    });
    const lookup = createSsrfGuardedLookup(resolver.lookup);
    vi.stubEnv("SSRF_ALLOW_PRIVATE_NETWORKS", "true");
    await expect(lookupOnce(lookup, "intranet.test")).resolves.toEqual([{ address: "10.0.0.5", family: 4 }]);
    await expect(lookupOnce(lookup, "meta.test")).rejects.toBeInstanceOf(SsrfBlockedError);
    await expect(lookupOnce(lookup, "meta6.test")).rejects.toBeInstanceOf(SsrfBlockedError);

    constants.IS_SELF_HOSTED = false;
    await expect(lookupOnce(lookup, "intranet.test")).rejects.toBeInstanceOf(SsrfBlockedError);
  });

  it("keeps the E2E exception to the literal names localhost and 127.0.0.1", async () => {
    const resolver = fakeResolver({
      localhost: [[{ address: "127.0.0.1", family: 4 }]],
      "foo.localhost": [[{ address: "127.0.0.1", family: 4 }]],
    });
    const lookup = createSsrfGuardedLookup(resolver.lookup);
    await expect(lookupOnce(lookup, "localhost")).rejects.toBeInstanceOf(SsrfBlockedError);
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "1");
    await expect(lookupOnce(lookup, "localhost")).resolves.toEqual([{ address: "127.0.0.1", family: 4 }]);
    await expect(lookupOnce(lookup, "foo.localhost")).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(() => assertHostLiteralAllowed("127.0.0.1")).not.toThrow();
    expect(() => assertHostLiteralAllowed("127.0.0.2")).toThrow(SsrfBlockedError);
  });
});

describe("IP literals", () => {
  it.each(["127.0.0.1", "10.0.0.1", "169.254.169.254", "::1", "[::1]", "::ffff:127.0.0.1", "0.0.0.0"])(
    "refuses the literal %s",
    (literal) => {
      expect(() => assertHostLiteralAllowed(literal)).toThrow(SsrfBlockedError);
    }
  );

  it("lets public literals and host names through (names are checked by the lookup)", () => {
    expect(() => assertHostLiteralAllowed("93.184.216.34")).not.toThrow();
    expect(() => assertHostLiteralAllowed("example.com")).not.toThrow();
  });
});

describe("safeFetch over real sockets", () => {
  let publicServer: Awaited<ReturnType<typeof startServer>>;
  let internalServer: Awaited<ReturnType<typeof startServer>>;

  beforeAll(async () => {
    internalServer = await startServer("127.0.0.2", (_req, res) => {
      res.end("INTERNAL-SECRET");
    });
    publicServer = await startServer("127.0.0.1", (req, res, hit) => {
      const url = new URL(req.url ?? "/", "http://x");
      if (url.pathname === "/redirect") {
        res.writeHead(Number(url.searchParams.get("status") ?? 302), {
          location: url.searchParams.get("to") ?? "/",
        });
        res.end();
      } else if (url.pathname === "/loop") {
        res.writeHead(302, { location: "/loop" });
        res.end();
      } else if (url.pathname === "/big") {
        res.end(Buffer.alloc(200_000, "a"));
      } else if (url.pathname === "/bomb") {
        res.writeHead(200, { "content-encoding": "gzip" });
        res.end(zlib.gzipSync(Buffer.alloc(5_000_000, 0)));
      } else if (url.pathname === "/gzip") {
        res.writeHead(200, { "content-encoding": "gzip", "content-type": "text/plain" });
        res.end(zlib.gzipSync("compressed-hello"));
      } else if (url.pathname === "/slow") {
        // never answers
      } else if (url.pathname === "/echo") {
        res.writeHead(200, { "content-type": "application/json", etag: '"v1"' });
        res.end(
          JSON.stringify({ method: hit.method, body: hit.body, auth: hit.headers.authorization ?? null })
        );
      } else {
        res.end("public-ok");
      }
    });
  });
  afterAll(async () => {
    await publicServer.close();
    await internalServer.close();
  });
  beforeEach(() => {
    policy.loopbackStandIn = true;
    publicServer.hits.length = 0;
    internalServer.hits.length = 0;
  });

  it("delivers a request to a public host and returns a normal Response", async () => {
    const resolver = fakeResolver({ "public.test": [[{ address: "127.0.0.1", family: 4 }]] });
    const response = await safeFetch(
      `http://public.test:${publicServer.port}/echo`,
      {
        method: "POST",
        body: '{"a":1}',
        headers: { "Content-Type": "application/json", Authorization: "Basic x" },
      },
      { agents: agentsFor(resolver) }
    );
    expect(response.status).toBe(200);
    expect(response.ok).toBe(true);
    expect(response.url).toBe(`http://public.test:${publicServer.port}/echo`);
    expect(response.headers.get("etag")).toBe('"v1"');
    await expect(response.json()).resolves.toEqual({ method: "POST", body: '{"a":1}', auth: "Basic x" });
    expect(publicServer.hits[0].headers.host).toBe(`public.test:${publicServer.port}`);
  });

  it("DNS rebinding: the address that was checked is the address that is connected to", async () => {
    // First answer public, every later answer internal. Validate-then-fetch would reach 127.0.0.2.
    const resolver = fakeResolver({
      "rebind.test": [[{ address: "127.0.0.1", family: 4 }], [{ address: "127.0.0.2", family: 4 }]],
    });
    const agents = agentsFor(resolver);
    const first = await safeFetch(`http://rebind.test:${publicServer.port}/`, {}, { agents });
    expect(await first.text()).toBe("public-ok");
    expect(resolver.calls).toEqual(["rebind.test"]);

    // The next connection resolves again, gets the internal address and is refused at connect time.
    await expect(
      safeFetch(`http://rebind.test:${internalServer.port}/`, {}, { agents })
    ).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(resolver.calls).toEqual(["rebind.test", "rebind.test"]);
    expect(internalServer.hits).toHaveLength(0);
  });

  it("does not follow a redirect to a host that resolves to an internal address", async () => {
    const resolver = fakeResolver({
      "public.test": [[{ address: "127.0.0.1", family: 4 }]],
      "internal.test": [[{ address: "127.0.0.2", family: 4 }]],
    });
    const to = encodeURIComponent(`http://internal.test:${internalServer.port}/secret`);
    await expect(
      safeFetch(
        `http://public.test:${publicServer.port}/redirect?to=${to}`,
        {},
        { agents: agentsFor(resolver) }
      )
    ).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(publicServer.hits).toHaveLength(1);
    expect(internalServer.hits).toHaveLength(0);
  });

  it("does not follow a redirect to an internal IP literal", async () => {
    const resolver = fakeResolver({ "public.test": [[{ address: "127.0.0.1", family: 4 }]] });
    const to = encodeURIComponent(`http://127.0.0.2:${internalServer.port}/secret`);
    await expect(
      safeFetch(
        `http://public.test:${publicServer.port}/redirect?to=${to}`,
        {},
        { agents: agentsFor(resolver) }
      )
    ).rejects.toBeInstanceOf(SsrfBlockedError);
    expect(internalServer.hits).toHaveLength(0);
  });

  it("the agent refuses an internal literal even when the URL check is skipped (client libraries)", async () => {
    const { httpAgent } = agentsFor(fakeResolver({}));
    const error = await new Promise<Error>((resolve) => {
      const request = http.request(
        { host: "127.0.0.2", port: internalServer.port, path: "/", agent: httpAgent },
        () => resolve(new Error("connected"))
      );
      request.on("error", resolve);
      request.end();
    });
    expect(error).toBeInstanceOf(SsrfBlockedError);
    expect(internalServer.hits).toHaveLength(0);
  });

  it("follows allowed redirects, bounded, and returns redirects untouched in manual mode", async () => {
    const resolver = fakeResolver({ "public.test": [[{ address: "127.0.0.1", family: 4 }]] });
    const agents = agentsFor(resolver);
    const base = `http://public.test:${publicServer.port}`;

    const followed = await safeFetch(`${base}/redirect?to=${encodeURIComponent("/echo")}`, {}, { agents });
    expect(followed.url).toBe(`${base}/echo`);

    const manual = await safeFetch(`${base}/redirect?to=%2Fecho`, { redirect: "manual" }, { agents });
    expect(manual.status).toBe(302);
    expect(manual.headers.get("location")).toBe("/echo");

    await expect(safeFetch(`${base}/loop`, {}, { agents, maxRedirects: 3 })).rejects.toThrow(
      "too many redirects"
    );
    await expect(safeFetch(`${base}/redirect?to=%2Fecho`, { redirect: "error" }, { agents })).rejects.toThrow(
      "unexpected redirect"
    );
  });

  it("drops credentials on a redirect to another origin and turns POST into GET on 302/303", async () => {
    const resolver = fakeResolver({
      "public.test": [[{ address: "127.0.0.1", family: 4 }]],
      "other.test": [[{ address: "127.0.0.1", family: 4 }]],
    });
    const agents = agentsFor(resolver);
    const to = encodeURIComponent(`http://other.test:${publicServer.port}/echo`);
    const crossOrigin = await safeFetch(
      `http://public.test:${publicServer.port}/redirect?status=303&to=${to}`,
      { method: "POST", body: "x=1", headers: { Authorization: "Basic secret" } },
      { agents }
    );
    await expect(crossOrigin.json()).resolves.toEqual({ method: "GET", body: "", auth: null });

    const sameOrigin = await safeFetch(
      `http://public.test:${publicServer.port}/redirect?status=307&to=%2Fecho`,
      { method: "POST", body: "x=1", headers: { Authorization: "Basic secret" } },
      { agents }
    );
    await expect(sameOrigin.json()).resolves.toEqual({ method: "POST", body: "x=1", auth: "Basic secret" });
  });

  it("caps the response size, also after decompression", async () => {
    const resolver = fakeResolver({ "public.test": [[{ address: "127.0.0.1", family: 4 }]] });
    const agents = agentsFor(resolver);
    const base = `http://public.test:${publicServer.port}`;
    await expect(safeFetch(`${base}/big`, {}, { agents, maxResponseBytes: 100_000 })).rejects.toThrow(
      "larger than"
    );
    await expect(safeFetch(`${base}/bomb`, {}, { agents, maxResponseBytes: 100_000 })).rejects.toThrow(
      "larger than"
    );
    const gzip = await safeFetch(`${base}/gzip`, {}, { agents });
    expect(await gzip.text()).toBe("compressed-hello");
  });

  it("gives up after the timeout and honours an abort signal", async () => {
    const resolver = fakeResolver({ "public.test": [[{ address: "127.0.0.1", family: 4 }]] });
    const agents = agentsFor(resolver);
    const base = `http://public.test:${publicServer.port}`;
    await expect(safeFetch(`${base}/slow`, {}, { agents, timeoutMs: 150 })).rejects.toThrow("timed out");
    await expect(
      safeFetch(`${base}/slow`, { signal: AbortSignal.timeout(150) }, { agents })
    ).rejects.toThrow();
  });

  it("refuses other schemes and URLs with credentials", async () => {
    await expect(safeFetch("file:///etc/passwd")).rejects.toBeInstanceOf(SsrfBlockedError);
    await expect(safeFetch("gopher://public.test/")).rejects.toBeInstanceOf(SsrfBlockedError);
    await expect(safeFetch("http://user:pw@public.test/")).rejects.toBeInstanceOf(SsrfBlockedError);
  });
});

describe("safeFetch with the real rules", () => {
  let server: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    server = await startServer("127.0.0.1", (_req, res) => res.end("loopback-service"));
  });
  afterAll(() => server.close());
  beforeEach(() => {
    server.hits.length = 0;
  });

  it("does not reach a loopback service by literal, by name or by a mapped address", async () => {
    const resolver = fakeResolver({
      "rebind.test": [[{ address: "127.0.0.1", family: 4 }]],
      "mapped.test": [[{ address: "::ffff:127.0.0.1", family: 6 }]],
    });
    const agents = agentsFor(resolver);
    for (const url of [
      `http://127.0.0.1:${server.port}/`,
      `http://[::ffff:127.0.0.1]:${server.port}/`,
      `http://2130706433:${server.port}/`,
      `http://localhost:${server.port}/`,
      `http://rebind.test:${server.port}/`,
      `http://mapped.test:${server.port}/`,
    ]) {
      await expect(safeFetch(url, {}, { agents }), url).rejects.toBeInstanceOf(SsrfBlockedError);
    }
    expect(server.hits).toHaveLength(0);
  });

  it("reaches it when the operator allowed private networks", async () => {
    vi.stubEnv("SSRF_ALLOW_PRIVATE_NETWORKS", "true");
    const response = await safeFetch(`http://127.0.0.1:${server.port}/`);
    expect(await response.text()).toBe("loopback-service");
  });

  it("reaches localhost in an E2E build, as the E2E suites need", async () => {
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "1");
    const response = await safeFetch(`http://127.0.0.1:${server.port}/`);
    expect(await response.text()).toBe("loopback-service");
  });
});
