import { render, screen, cleanup } from "@testing-library/react";
import { vi } from "vitest";

import BookingPageTagManager, { handleEvent, substituteAppData } from "./BookingPageTagManager";

// NOTE:  We don't intentionally mock appStoreMetadata as that also tests config.json and generated files for us for no cost. If it becomes a pain in future, we could just start mocking it.

vi.mock("next/script", () => {
  return {
    default: ({ ...props }) => {
      return <div {...props} />;
    },
  };
});

const windowProps: string[] = [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function setOnWindow(prop: any, value: any) {
  window[prop] = value;
  windowProps.push(prop);
}

afterEach(() => {
  windowProps.forEach((prop) => {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    //@ts-ignore
    delete window[prop];
  });
  windowProps.splice(0);
  vi.unstubAllEnvs();
  cleanup();
});

describe("BookingPageTagManager", () => {
  it("GTM App when enabled should have its scripts added with appropriate trackingID and $pushEvent replacement", () => {
    const GTM_CONFIG = {
      enabled: true,
      trackingId: "GTM-123",
    };
    render(
      <BookingPageTagManager
        eventType={{
          metadata: {
            apps: {
              gtm: GTM_CONFIG,
            },
          },
          price: 0,
          currency: "USD",
        }}
      />
    );
    const scripts = screen.getAllByTestId("cal-analytics-app-gtm");
    const trackingScript = scripts[0];
    const pushEventScript = scripts[1];
    expect(trackingScript.innerHTML).toContain(GTM_CONFIG.trackingId);
    expect(pushEventScript.innerHTML).toContain("cal_analytics_app__gtm");
  });

  const renderApp = (appId: string, appData: Record<string, unknown>) => {
    render(
      <BookingPageTagManager
        eventType={{
          metadata: {
            apps: {
              [appId]: { enabled: true, ...appData },
            },
          },
          price: 0,
          currency: "USD",
        }}
      />
    );
    return screen
      .getAllByTestId(`cal-analytics-app-${appId}`)
      .map((script) => script.textContent)
      .join("\n");
  };

  // posthog is covered by the same code path but is not asserted through the DOM here: its
  // template contains a bare `<` (`n<o.length`), which the div that stands in for next/script
  // in this file parses as markup, so textContent stops before the substituted value.
  it.each([
    ["gtm", { trackingId: "GTM-X');alert(1);//" }, "GTM-X');alert(1);//"],
    ["matomo", { MATOMO_URL: "https://x", SITE_ID: "1'-alert(1)-'" }, "1'-alert(1)-'"],
    ["metapixel", { trackingId: "1');alert(1);//" }, "1');alert(1);//"],
  ])("%s keeps app data inside the JS string literal it is substituted into", (appId, appData, value) => {
    // The Matomo case names an installation of its own, which the operator has to allow.
    vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS", "https://x");
    const source = renderApp(appId, appData);

    // The raw value would close the literal; only its escaped form may appear.
    expect(source).not.toContain(value);
    expect(source).toContain(value.replace(/'/g, "\\'"));
  });

  it("escapes characters that would end the inline script element", () => {
    const source = renderApp("gtm", { trackingId: "GTM-X</script><script>alert(1)</script>" });

    expect(source).not.toContain("</script>");
    expect(source).toContain("\\x3C/script\\x3E");
  });

  it("escapes the interpolation opener so a value cannot interpolate in a template literal", () => {
    const source = renderApp("gtm", { trackingId: "GTM-X${alert(1)}" });

    // No shipped template delimits its literals with backticks today, but a value that carries
    // the opener must not become active interpolation if one ever does.
    expect(source).not.toContain("GTM-X${alert(1)}");
    expect(source).toContain("GTM-X\\${alert(1)}");
  });

  it("leaves a legitimate tracking id untouched", () => {
    const source = renderApp("gtm", { trackingId: "GTM-ABC123" });

    expect(source).toContain("'GTM-ABC123'");
    expect(source).not.toContain("\\");
  });

  it("GTM App when disabled should not have its scripts added", () => {
    const GTM_CONFIG = {
      enabled: false,
      trackingId: "GTM-123",
    };
    render(
      <BookingPageTagManager
        eventType={{
          metadata: {
            apps: {
              gtm: GTM_CONFIG,
            },
          },
          price: 0,
          currency: "USD",
        }}
      />
    );
    const scripts = screen.queryAllByTestId("cal-analytics-app-gtm");
    expect(scripts.length).toBe(0);
  });

  it("should not add scripts for an app that doesnt have tag defined(i.e. non-analytics app)", () => {
    render(
      <BookingPageTagManager
        eventType={{
          metadata: {
            apps: {
              // zoomvideo declares no app data, which zod 4 types as an object without keys.
              zoomvideo: {
                enabled: true,
              } as never,
            },
          },
          price: 0,
          currency: "USD",
        }}
      />
    );
    const scripts = screen.queryAllByTestId("cal-analytics-app-zoomvideo");
    expect(scripts.length).toBe(0);
  });

  it("should not crash for an app that doesnt exist", () => {
    render(
      <BookingPageTagManager
        eventType={{
          metadata: {
            apps: {
              //@ts-expect-error Testing for non-existent app
              nonexistentapp: {
                enabled: true,
              },
            },
          },
          price: 0,
          currency: "USD",
        }}
      />
    );
    const scripts = screen.queryAllByTestId("cal-analytics-app-zoomvideo");
    expect(scripts.length).toBe(0);
  });

  it("should suppress non-BAA ad trackers (metapixel) when baa-for-hipaa is enabled", () => {
    render(
      <BookingPageTagManager
        eventType={{
          metadata: {
            apps: {
              metapixel: {
                enabled: true,
                trackingId: "123456789",
              },
              // @ts-expect-error "baa-for-hipaa" is not part of the generated app schemas
              "baa-for-hipaa": {
                enabled: true,
              },
            },
          },
          price: 0,
          currency: "USD",
        }}
      />
    );
    const scripts = screen.queryAllByTestId("cal-analytics-app-metapixel");
    expect(scripts.length).toBe(0);
  });

  it("should render non-BAA ad trackers (metapixel) when baa-for-hipaa is not enabled", () => {
    render(
      <BookingPageTagManager
        eventType={{
          metadata: {
            apps: {
              metapixel: {
                enabled: true,
                trackingId: "123456789",
              },
            },
          },
          price: 0,
          currency: "USD",
        }}
      />
    );
    const scripts = screen.getAllByTestId("cal-analytics-app-metapixel");
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts[0].innerHTML).toContain("123456789");
  });
});

describe("BookingPageTagManager - where an app's script may come from", () => {
  const scriptsOf = (appId: string, appData: Record<string, unknown>) => {
    render(
      <BookingPageTagManager
        eventType={{
          metadata: { apps: { [appId]: { enabled: true, ...appData } } },
          price: 0,
          currency: "USD",
        }}
      />
    );
    return screen.queryAllByTestId(`cal-analytics-app-${appId}`);
  };

  it.each([
    ["plausible", { PLAUSIBLE_URL: "data:application/javascript,window.__probe=1", trackingId: "x" }],
    ["umami", { SCRIPT_URL: "data:application/javascript,window.__probe=1", SITE_ID: "x" }],
    ["databuddy", { DATABUDDY_SCRIPT_URL: "javascript:alert(1)", CLIENT_ID: "x" }],
    ["matomo", { MATOMO_URL: "data:text/javascript,alert(1)//", SITE_ID: "1" }],
    ["plausible", { PLAUSIBLE_URL: "blob:https://plausible.io/0f0f", trackingId: "x" }],
    ["plausible", { PLAUSIBLE_URL: "//evil.example/x.js", trackingId: "x" }],
  ])("%s does not load a script from a URL that is not http(s)", (appId, appData) => {
    expect(scriptsOf(appId, appData)).toHaveLength(0);
  });

  it.each([
    ["plausible", { PLAUSIBLE_URL: "https://evil.example/script.js", trackingId: "x" }],
    ["umami", { SCRIPT_URL: "https://evil.example/script.js", SITE_ID: "x" }],
    ["databuddy", { DATABUDDY_SCRIPT_URL: "https://evil.example/databuddy.js", CLIENT_ID: "x" }],
    ["databuddy", { DATABUDDY_API_URL: "https://evil.example", CLIENT_ID: "x" }],
    ["matomo", { MATOMO_URL: "https://evil.example", SITE_ID: "1" }],
    ["posthog", { API_HOST: "https://evil.example", TRACKING_ID: "phc_x" }],
    // The vendor's host as user name, or as a prefix of another host, is still another origin.
    ["plausible", { PLAUSIBLE_URL: "https://plausible.io@evil.example/script.js", trackingId: "x" }],
    ["plausible", { PLAUSIBLE_URL: "https://plausible.io.evil.example/script.js", trackingId: "x" }],
  ])("%s does not load a script from an origin nobody allowed", (appId, appData) => {
    expect(scriptsOf(appId, appData)).toHaveLength(0);
  });

  it("loads the vendor's script from the address the settings form stores by default", () => {
    const [script] = scriptsOf("plausible", {
      PLAUSIBLE_URL: "https://plausible.io/js/script.js",
      trackingId: "example.com",
    });

    expect(script.getAttribute("src")).toBe("https://plausible.io/js/script.js");
  });

  it("loads the vendor's script from another path of the vendor's origin", () => {
    const [script] = scriptsOf("umami", { SCRIPT_URL: "https://cloud.umami.is/other.js", SITE_ID: "x" });

    expect(script.getAttribute("src")).toBe("https://cloud.umami.is/other.js");
  });

  it("loads a self-hosted script once the operator allowed its origin", () => {
    vi.stubEnv("NEXT_PUBLIC_ANALYTICS_ALLOWED_ORIGINS", "https://stats.example.org, https://matomo.example.org");

    const [plausible] = scriptsOf("plausible", {
      PLAUSIBLE_URL: "https://stats.example.org/js/script.js",
      trackingId: "x",
    });
    expect(plausible.getAttribute("src")).toBe("https://stats.example.org/js/script.js");

    const [matomo] = scriptsOf("matomo", { MATOMO_URL: "https://matomo.example.org", SITE_ID: "1" });
    expect(matomo.getAttribute("src")).toBe("https://matomo.example.org/matomo.js");
  });

  it("puts no script on the page when the address field it needs has no value", () => {
    expect(scriptsOf("matomo", { SITE_ID: "1" })).toHaveLength(0);
    expect(scriptsOf("plausible", { trackingId: "example.com" })).toHaveLength(0);
  });

  it("keeps apps with a fixed script address working", () => {
    const scripts = scriptsOf("ga4", { trackingId: "G-123" });

    expect(scripts[0].getAttribute("src")).toBe("https://www.googletagmanager.com/gtag/js?id=G-123");
  });

  it("puts no GA4 script on the page for an id that is not a Google tag id", () => {
    // gtag.js serves a tag manager container for a GTM- id
    expect(scriptsOf("ga4", { trackingId: "GTM-ATTACKR" })).toHaveLength(0);
    expect(scriptsOf("ga4", { TRACKING_ID: "GTM-ATTACKR" })).toHaveLength(0);
    expect(scriptsOf("ga4", { trackingId: "G-X'});alert(1);gtag('config',('" })).toHaveLength(0);
    expect(scriptsOf("ga4", { trackingId: "G-1&id=GTM-ATTACKR" })).toHaveLength(0);
  });

  it("substitutes nested placeholders of a value neither on the page nor without end", () => {
    const scripts = scriptsOf("gtm", { trackingId: "GTM-AAAAAAAAAAAAAAAA{TRACKING_ID}" });

    expect(scripts.map((script) => script.textContent).join("")).toContain("GTM-AAAAAAAAAAAAAAAA{TRACKING_ID}");
  });
});

describe("substituteAppData", () => {
  it("replaces every occurrence of the placeholders that have a value", () => {
    expect(substituteAppData("a={A}&b={B}&a2={A}&c={C}", { A: "1", B: 2, C: "" })).toBe("a=1&b=2&a2=1&c={C}");
    expect(substituteAppData("{A}", { A: "$&" }, (value) => `<${value}>`)).toBe("<$&>");
  });

  it("walks the template once: a value that names itself or another placeholder stays literal", () => {
    expect(substituteAppData("id={TRACKING_ID}", { TRACKING_ID: "G-AAAAAAAAAAAAAAAA{TRACKING_ID}" })).toBe(
      "id=G-AAAAAAAAAAAAAAAA{TRACKING_ID}"
    );
    expect(substituteAppData("{A}", { A: "{B}", B: "secret" })).toBe("{B}");
  });
});

describe("handleEvent", () => {
  it("sends events to an opener of the same origin only", () => {
    const postMessage = vi.fn();
    setOnWindow("opener", { postMessage });

    handleEvent({ detail: { type: "bookingSuccessful", booking: { uid: "abc" } } });

    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith(
      { type: "CAL:bookingSuccessful", booking: { uid: "abc" } },
      window.location.origin
    );
  });

  it("should not push internal events to analytics apps", () => {
    expect(
      handleEvent({
        detail: {
          // Internal event
          type: "__abc",
        },
      })
    ).toBe(false);

    expect(
      handleEvent({
        detail: {
          // Not an internal event
          type: "_abc",
        },
      })
    ).toBe(true);
  });

  it("should call the function on window with the event name and data", () => {
    const pushEventXyz = vi.fn();
    const pushEventAnything = vi.fn();
    const pushEventRandom = vi.fn();
    const pushEventNotme = vi.fn();

    setOnWindow("cal_analytics_app__xyz", pushEventXyz);
    setOnWindow("cal_analytics_app__anything", pushEventAnything);
    setOnWindow("cal_analytics_app_random", pushEventRandom);
    setOnWindow("cal_analytics_notme", pushEventNotme);

    handleEvent({
      detail: {
        type: "abc",
        key: "value",
      },
    });

    expect(pushEventXyz).toHaveBeenCalledWith({
      name: "abc",
      data: {
        key: "value",
      },
    });

    expect(pushEventAnything).toHaveBeenCalledWith({
      name: "abc",
      data: {
        key: "value",
      },
    });

    expect(pushEventRandom).toHaveBeenCalledWith({
      name: "abc",
      data: {
        key: "value",
      },
    });

    expect(pushEventNotme).not.toHaveBeenCalled();
  });

  it("should not error if accidentally the value is not a function", () => {
    const pushEventNotAfunction = "abc";
    const pushEventAnything = vi.fn();
    setOnWindow("cal_analytics_app__notafun", pushEventNotAfunction);
    setOnWindow("cal_analytics_app__anything", pushEventAnything);

    handleEvent({
      detail: {
        type: "abc",
        key: "value",
      },
    });

    // No error for cal_analytics_app__notafun and pushEventAnything is called
    expect(pushEventAnything).toHaveBeenCalledWith({
      name: "abc",
      data: {
        key: "value",
      },
    });
  });
});
