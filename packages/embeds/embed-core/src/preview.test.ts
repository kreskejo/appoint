import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * /embed/preview.html is served from the app's own origin. Audit findings M1 (any window could send it
 * instructions, `init` with a `javascript:` origin ended in iframe.src) and M2 (`embedLibUrl` accepted any
 * loopback port and any host sharing the last two labels, and became a <script src>).
 */
const WEBAPP_URL = "https://app.victim.co.uk";

type PreviewCal = { q: unknown[][] } & ((...args: unknown[]) => void);

function previewUrl({ embedLibUrl, bookerUrl }: { embedLibUrl: string; bookerUrl: string }) {
  const url = new URL(`${WEBAPP_URL}/embed/preview.html`);
  url.searchParams.set("embedType", "inline");
  url.searchParams.set("calLink", "pro/30min");
  url.searchParams.set("embedLibUrl", embedLibUrl);
  url.searchParams.set("bookerUrl", bookerUrl);
  return url.toString();
}

function loadedScripts() {
  return Array.from(document.head.querySelectorAll("script")).map((script) => script.src);
}

describe("embed preview page", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("EMBED_PUBLIC_WEBAPP_URL", WEBAPP_URL);
    vi.stubEnv("EMBED_PUBLIC_EMBED_LIB_URL", "");
    // The framing check can't be met in jsdom (the window is always top-level); the E2E switch skips it,
    // like the browser tests do. Everything asserted below must hold with the switch on.
    vi.stubEnv("NEXT_PUBLIC_IS_E2E", "1");
    window.matchMedia = vi.fn(() => ({ matches: false, addEventListener: vi.fn() })) as never;
    vi.stubGlobal(
      "MediaQueryListEvent",
      class {
        matches: boolean;
        constructor(_type: string, init: { matches: boolean }) {
          this.matches = init.matches;
        }
      }
    );
    document.head.innerHTML = "";
    // @ts-expect-error the snippet in preview.ts creates it
    delete window.Cal;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["a loopback port", "http://localhost:1/x.js"],
    ["a loopback address", "http://127.0.0.1:9/x.js"],
    ["a host sharing the last two labels", "https://evil.co.uk/x.js"],
    ["a sibling subdomain", "https://cdn.victim.co.uk/x.js"],
    ["a lookalike host", "https://app.victim.co.uk.evil.example/x.js"],
    ["the app host as credentials", "https://app.victim.co.uk@evil.example/x.js"],
    ["another port of the app host", "https://app.victim.co.uk:8443/x.js"],
    ["a javascript: URL", "javascript:alert(1)"],
  ])("refuses to load the embed library from %s", async (_name, embedLibUrl) => {
    vi.spyOn(document, "URL", "get").mockReturnValue(previewUrl({ embedLibUrl, bookerUrl: WEBAPP_URL }));

    await expect(import("./preview")).rejects.toThrow('Invalid "embedLibUrl".');
    expect(loadedScripts()).toEqual([]);
    expect(window.Cal).toBeUndefined();
  });

  it.each([
    ["a foreign host", "https://evil.co.uk"],
    ["a javascript: URL", "javascript:alert(document.domain)//"],
    ["a loopback port", "http://localhost:1"],
  ])("refuses a bookerUrl on %s", async (_name, bookerUrl) => {
    vi.spyOn(document, "URL", "get").mockReturnValue(
      previewUrl({ embedLibUrl: `${WEBAPP_URL}/embed/embed.js`, bookerUrl })
    );

    await expect(import("./preview")).rejects.toThrow('Invalid "bookerUrl".');
    expect(loadedScripts()).toEqual([]);
  });

  it("loads the library from the app's own origin and takes instructions from the framing dashboard only", async () => {
    vi.spyOn(document, "URL", "get").mockReturnValue(
      previewUrl({ embedLibUrl: `${WEBAPP_URL}/embed/embed.js`, bookerUrl: WEBAPP_URL })
    );

    await import("./preview");

    expect(loadedScripts()).toEqual([`${WEBAPP_URL}/embed/embed.js`]);
    const cal = window.Cal as unknown as PreviewCal;
    const queuedBefore = cal.q.length;
    expect(cal.q[0][0]).toBe("init");

    const forged = {
      mode: "cal:preview",
      type: "instruction",
      instruction: { name: "init", arg: { origin: "javascript:alert(document.domain)//" } },
    };
    const thirdParty = document.body.appendChild(document.createElement("iframe")).contentWindow as Window;

    // Another window (opener, sibling frame, a foreign page framing the preview)
    window.dispatchEvent(
      new MessageEvent("message", { source: thirdParty, origin: "https://evil.example", data: forged })
    );
    window.dispatchEvent(
      new MessageEvent("message", { source: thirdParty, origin: WEBAPP_URL, data: forged })
    );
    window.dispatchEvent(new MessageEvent("message", { source: null, origin: WEBAPP_URL, data: forged }));
    // The parent window, but not on the app's origin
    window.dispatchEvent(
      new MessageEvent("message", { source: window, origin: "https://evil.example", data: forged })
    );
    window.dispatchEvent(
      new MessageEvent("message", {
        source: window,
        origin: "https://app.victim.co.uk.evil.example",
        data: forged,
      })
    );
    expect(cal.q.length).toBe(queuedBefore);

    // In jsdom `window.parent === window`: this is the snippet generator talking to its preview
    window.dispatchEvent(
      new MessageEvent("message", {
        source: window,
        origin: WEBAPP_URL,
        data: {
          mode: "cal:preview",
          type: "instruction",
          instruction: { name: "ui", arg: { theme: "dark" } },
        },
      })
    );
    expect(cal.q.length).toBe(queuedBefore + 1);
    expect(Array.from(cal.q[cal.q.length - 1] as ArrayLike<unknown>)).toEqual(["ui", { theme: "dark" }]);
  });
});
