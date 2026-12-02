import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@calcom/lib/crypto", () => ({
  symmetricDecrypt: (text: string) => text,
}));

// The shared test setup replaces the Exchange services by mocks; these tests are about the real ones.
type Build = (credential: never) => { listCalendars: () => Promise<unknown> };
const actual = async (path: string) => (await vi.importActual<{ default: Build }>(path)).default;
const Build2013 = await actual("../exchange2013calendar/lib/CalendarService");
const Build2016 = await actual("../exchange2016calendar/lib/CalendarService");
const BuildEws = await actual("../exchangecalendar/lib/CalendarService");
import {
  assertExchangeUrlAllowed,
  getGuardedEwsRequestOptions,
  SsrfSafeEwsXhrApi,
} from "./ssrfSafeEwsXhrApi";
const credential = (key: Record<string, unknown>) =>
  ({
    id: 1,
    key: JSON.stringify(key),
    userId: 1,
    user: { email: "u@example.com" },
    type: "exchange",
  }) as never;

const services = (url: string) => ({
  exchange2013: Build2013(credential({ username: "u", password: "p", url })),
  exchange2016: Build2016(credential({ username: "u", password: "p", url })),
  exchangeEws: BuildEws(
    credential({ username: "u@example.com", password: "p", url, authenticationMethod: 0, exchangeVersion: 7 })
  ),
});

describe("Exchange apps and user-supplied server URLs", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(new Response("denied", { status: 401, statusText: "Unauthorized" }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it.each([
    "http://10.13.37.91:18081/EWS/Exchange.asmx",
    "http://127.0.0.1:6379/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/EWS/Exchange.asmx",
    "http://localhost:5432/",
    "file:///etc/passwd",
  ])("none of the three apps sends a request to %s", async (url) => {
    for (const [name, service] of Object.entries(services(url))) {
      await expect(service.listCalendars(), name).rejects.toBeDefined();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("all three reach a public server through the guarded client, with their credentials", async () => {
    for (const [name, service] of Object.entries(services("https://mail.example.com/EWS/Exchange.asmx"))) {
      fetchMock.mockClear();
      await expect(service.listCalendars(), name).rejects.toBeDefined();
      expect(fetchMock, name).toHaveBeenCalled();
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("https://mail.example.com/EWS/Exchange.asmx");
      expect(init).toMatchObject({ method: "POST", redirect: "manual" });
      expect(JSON.stringify(init.headers)).toContain("Basic ");
    }
  });

  it("does not pass the network error text on to the caller", async () => {
    fetchMock.mockRejectedValue(new Error("connect ECONNREFUSED 10.13.37.91:18999"));
    const error = await new SsrfSafeEwsXhrApi()
      .xhr({ url: "https://mail.example.com/EWS/Exchange.asmx", data: "<x/>" })
      .catch((e) => e);
    expect(JSON.stringify(error)).not.toContain("ECONNREFUSED");
    expect(error.statusText).toBe("Could not reach the Exchange server");
  });

  it("checks the URL and gives the NTLM client a guarded lookup, a redirect check and a timeout", () => {
    expect(() => assertExchangeUrlAllowed("http://192.168.1.10/EWS/Exchange.asmx")).toThrow("not allowed");
    expect(() => assertExchangeUrlAllowed("https://mail.example.com/EWS/Exchange.asmx")).not.toThrow();

    const options = getGuardedEwsRequestOptions() as {
      lookup: unknown;
      timeout: number;
      beforeRedirect: (o: { hostname: string }) => void;
    };
    expect(typeof options.lookup).toBe("function");
    expect(options.timeout).toBeGreaterThan(0);
    expect(() => options.beforeRedirect({ hostname: "169.254.169.254" })).toThrow("not allowed");
    expect(() => options.beforeRedirect({ hostname: "mail.example.com" })).not.toThrow();
  });
});
