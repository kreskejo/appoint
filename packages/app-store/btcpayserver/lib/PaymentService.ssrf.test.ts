import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { btcpayCredentialKeysSchema } from "./btcpayCredentialKeysSchema";

const { buildBtcPayApiUrl, BuildPaymentService } =
  await vi.importActual<typeof import("./PaymentService")>("./PaymentService");

const key = (serverUrl: string) => ({
  serverUrl,
  storeId: "S1",
  apiKey: "attacker-token",
  webhookSecret: "w",
});
vi.mock("@calcom/features/bookings/repositories/PrismaBookingPaymentRepository", () => ({
  PrismaBookingPaymentRepository: class {
    createPaymentRecord = async (data: unknown) => data;
  },
}));
const create = (serverUrl: string) =>
  BuildPaymentService({ key: key(serverUrl) }).create(
    { amount: 100, currency: "USD" },
    1,
    1,
    "ev",
    "Booker",
    "ON_BOOKING" as never,
    "b@example.com",
    "Booker",
    "title",
    "title"
  );

describe("BTCPay server URL", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ id: "inv1", checkoutLink: "https://pay.example.com/i/inv1" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("keeps the fixed API path: a query string or fragment in the server URL is refused", () => {
    expect(buildBtcPayApiUrl("https://btcpay.example.com/", "/api/v1/stores/S1/invoices")).toBe(
      "https://btcpay.example.com/api/v1/stores/S1/invoices"
    );
    expect(buildBtcPayApiUrl("https://example.com/btcpay", "/api/v1/x")).toBe(
      "https://example.com/btcpay/api/v1/x"
    );
    expect(() => buildBtcPayApiUrl("http://10.13.37.91:18084/json?x=", "/api/v1/x")).toThrow();
    expect(() => buildBtcPayApiUrl("https://example.com/#", "/api/v1/x")).toThrow();
    expect(btcpayCredentialKeysSchema.safeParse(key("https://example.com/json?x=")).success).toBe(false);
    expect(btcpayCredentialKeysSchema.safeParse(key("https://example.com/?")).success).toBe(false);
    expect(btcpayCredentialKeysSchema.safeParse(key("ftp://example.com/")).success).toBe(false);
    expect(btcpayCredentialKeysSchema.safeParse(key("https://btcpay.example.com")).success).toBe(true);
  });

  it.each([
    "http://10.13.37.91:18084/json",
    "http://127.0.0.1:8025",
    "http://169.254.169.254",
    "http://[::1]:6379",
  ])("does not send the invoice request to %s", async (serverUrl) => {
    await expect(create(serverUrl)).rejects.toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends it to a public server, without following redirects", async () => {
    await create("https://btcpay.example.com");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("https://btcpay.example.com/api/v1/stores/S1/invoices");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "POST", redirect: "manual" });

    fetchMock.mockClear();
    fetchMock.mockResolvedValue(
      new Response(null, { status: 302, headers: { location: "http://10.0.0.1/" } })
    );
    await expect(create("https://btcpay.example.com")).rejects.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
