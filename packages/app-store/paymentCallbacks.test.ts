import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  payment: { findFirst: vi.fn(), update: vi.fn() },
  booking: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  credential: { findFirst: vi.fn() },
}));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock }));

const handlePaymentSuccess = vi.hoisted(() => vi.fn());
vi.mock("@calcom/app-store/_utils/payments/handlePaymentSuccess", () => ({ handlePaymentSuccess }));

const paypalClient = vi.hoisted(() => ({
  captureOrder: vi.fn(),
  isOrderCompleted: vi.fn(),
  getAccessToken: vi.fn(),
  verifyWebhook: vi.fn(),
}));
vi.mock("@calcom/app-store/paypal/lib/Paypal", () => ({
  default: class {
    captureOrder = paypalClient.captureOrder;
    isOrderCompleted = paypalClient.isOrderCompleted;
    getAccessToken = paypalClient.getAccessToken;
    verifyWebhook = paypalClient.verifyWebhook;
  },
}));

const parseInvoice = vi.hoisted(() => vi.fn());
vi.mock("@calcom/app-store/alby/lib/parseInvoice", () => ({ default: parseInvoice }));
vi.mock("raw-body", () => ({ default: async (req: { rawBody: string }) => Buffer.from(req.rawBody) }));

import { HttpError } from "@calcom/lib/http-error";

const response = () => {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    redirectedTo: undefined as string | undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    send(body: unknown) {
      this.body = body;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
    redirect(url: string) {
      this.redirectedTo = url;
      return this;
    },
  };
  return res;
};

beforeEach(() => {
  vi.clearAllMocks();
  handlePaymentSuccess.mockRejectedValue(new HttpError({ statusCode: 200, message: "paid and confirmed" }));
});

describe("HitPay return URL (AS-05)", () => {
  const paidBooking = {
    id: 13,
    amount: 52000,
    bookingId: 6693,
    data: { id: "x", url: "u", defaultLink: "d", email: "booker@example.com" },
    booking: {
      uid: "uid-6693",
      userId: 9162,
      user: { email: "host@example.com", username: "asvic" },
      responses: {},
      eventType: { slug: "expensive", teamId: null },
    },
  };

  it("does not cancel the booking, whatever status the caller puts into the query", async () => {
    const { default: handler } = await import("./hitpay/api/callback");
    prismaMock.payment.findFirst.mockResolvedValue(paidBooking);
    prismaMock.credential.findFirst.mockResolvedValue({ key: {} });

    for (const status of ["x", "failed", "canceled", undefined]) {
      const res = response();
      await handler(
        { method: "GET", query: { reference: "5e40f0e3", status } } as unknown as NextApiRequest,
        res as unknown as NextApiResponse
      );
      expect(res.redirectedTo).toBe("/asvic/expensive");
    }
    expect(prismaMock.booking.update).not.toHaveBeenCalled();
    expect(prismaMock.payment.update).not.toHaveBeenCalled();
    // only payments made through HitPay are looked at
    expect(prismaMock.payment.findFirst.mock.calls[0][0].where).toEqual({
      externalId: "5e40f0e3",
      appId: "hitpay",
    });
  });

  it("still sends the payer to the booking page after a completed payment", async () => {
    const { default: handler } = await import("./hitpay/api/callback");
    prismaMock.payment.findFirst.mockResolvedValue(paidBooking);
    prismaMock.credential.findFirst.mockResolvedValue({ key: {} });
    const res = response();
    await handler(
      { method: "GET", query: { reference: "5e40f0e3", status: "completed" } } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );
    expect(res.redirectedTo).toContain("/booking/uid-6693?");
    expect(prismaMock.booking.update).not.toHaveBeenCalled();
  });
});

describe("HitPay webhook lookup", () => {
  it("refuses a JSON object where the payment request id is expected", async () => {
    const { default: handler } = await import("./hitpay/api/webhook");
    const res = response();
    await handler(
      {
        method: "POST",
        body: { payment_request_id: { startsWith: "hp-" }, hmac: "0" },
      } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );
    expect(prismaMock.payment.findFirst).not.toHaveBeenCalled();
    expect(handlePaymentSuccess).not.toHaveBeenCalled();
  });
});

describe("Alby webhook (AS-03)", () => {
  const event = (referenceId: string) => ({
    method: "POST",
    headers: { "svix-id": "1", "svix-timestamp": "1", "svix-signature": "v1,x" },
    rawBody: JSON.stringify({ metadata: { payer_data: { appId: "cal.com", referenceId } } }),
  });
  const albyKey = {
    webhook_endpoint_secret: "whsec",
    account_id: "a",
    account_email: "a@b.c",
    account_lightning_address: "a@getalby.com",
    webhook_endpoint_id: "ep",
  };

  it("looks for the payment among Alby payments only", async () => {
    const { default: handler } = await import("./alby/api/webhook");
    prismaMock.payment.findFirst.mockResolvedValue(null);
    const res = response();
    await handler(event("5e40f0e3") as unknown as NextApiRequest, res as unknown as NextApiResponse);
    expect(prismaMock.payment.findFirst.mock.calls[0][0].where).toEqual({ uid: "5e40f0e3", appId: "alby" });
    expect(handlePaymentSuccess).not.toHaveBeenCalled();
  });

  it("does not compare satoshi with the minor units of another currency", async () => {
    const { default: handler } = await import("./alby/api/webhook");
    prismaMock.payment.findFirst.mockResolvedValue({
      id: 13,
      amount: 52000,
      currency: "usd",
      success: false,
      bookingId: 6693,
      booking: { user: { credentials: [{ key: albyKey }] } },
    });
    parseInvoice.mockResolvedValue({ amount: 52000 });
    const res = response();
    await handler(event("5e40f0e3") as unknown as NextApiRequest, res as unknown as NextApiResponse);
    expect(res.statusCode).toBe(400);
    expect(handlePaymentSuccess).not.toHaveBeenCalled();
  });

  it("settles a Lightning payment of the right amount once", async () => {
    const { default: handler } = await import("./alby/api/webhook");
    const payment = {
      id: 13,
      amount: 2100,
      currency: "BTC",
      success: false,
      bookingId: 6693,
      booking: { user: { credentials: [{ key: albyKey }] } },
    };
    prismaMock.payment.findFirst.mockResolvedValue(payment);
    parseInvoice.mockResolvedValue({ amount: 2100 });
    await handler(event("uid") as unknown as NextApiRequest, response() as unknown as NextApiResponse);
    expect(handlePaymentSuccess).toHaveBeenCalledTimes(1);
    expect(handlePaymentSuccess.mock.calls[0][0]).toMatchObject({
      paymentId: 13,
      bookingId: 6693,
      appSlug: "alby",
    });

    handlePaymentSuccess.mockClear();
    prismaMock.payment.findFirst.mockResolvedValue({ ...payment, success: true });
    await handler(event("uid") as unknown as NextApiRequest, response() as unknown as NextApiResponse);
    expect(handlePaymentSuccess).not.toHaveBeenCalled();
  });
});

describe("PayPal (AS-12)", () => {
  const paypalKey = { client_id: "c", secret_key: "s", webhook_id: "w" };
  const webhookEvent = (eventType: string) => ({
    method: "POST",
    headers: {
      "paypal-auth-algo": "a",
      "paypal-cert-url": "c",
      "paypal-transmission-id": "i",
      "paypal-transmission-sig": "s",
      "paypal-transmission-time": "t",
    },
    rawBody: JSON.stringify({
      id: "WH-1",
      create_time: "t",
      resource_type: "checkout-order",
      event_type: eventType,
      summary: "s",
      event_version: "1.0",
      resource_version: "2.0",
      resource: {
        create_time: "t",
        id: "ORDER-1",
        payment_source: {},
        intent: "CAPTURE",
        payer: { email_address: "b@example.com", payer_id: "p", address: { country_code: "DE" } },
      },
    }),
  });

  beforeEach(() => {
    prismaMock.payment.findFirst.mockResolvedValue({ id: 14, bookingId: 77, success: false });
    prismaMock.booking.findUnique.mockResolvedValue({ id: 77, userId: 5 });
    prismaMock.booking.findFirst.mockResolvedValue({ id: 77, userId: 5 });
    prismaMock.credential.findFirst.mockResolvedValue({ key: paypalKey });
  });

  it("an approved order that cannot be captured does not make the booking paid", async () => {
    const { default: handler } = await import("./paypal/api/webhook");
    paypalClient.captureOrder.mockResolvedValue(false);
    paypalClient.isOrderCompleted.mockResolvedValue(false);

    await handler(
      webhookEvent("CHECKOUT.ORDER.APPROVED") as unknown as NextApiRequest,
      response() as unknown as NextApiResponse
    );

    expect(paypalClient.verifyWebhook).toHaveBeenCalledTimes(1);
    expect(paypalClient.captureOrder).toHaveBeenCalledWith("ORDER-1");
    expect(handlePaymentSuccess).not.toHaveBeenCalled();
  });

  it("an approved order is captured and only then settled through the common payment path", async () => {
    const { default: handler } = await import("./paypal/api/webhook");
    paypalClient.captureOrder.mockResolvedValue(true);

    await handler(
      webhookEvent("CHECKOUT.ORDER.APPROVED") as unknown as NextApiRequest,
      response() as unknown as NextApiResponse
    );

    expect(handlePaymentSuccess).toHaveBeenCalledTimes(1);
    expect(handlePaymentSuccess.mock.calls[0][0]).toMatchObject({
      paymentId: 14,
      bookingId: 77,
      appSlug: "paypal",
    });
    expect(prismaMock.payment.findFirst.mock.calls[0][0].where).toEqual({
      externalId: "ORDER-1",
      appId: "paypal",
    });
  });

  it("an unverified event settles nothing", async () => {
    const { default: handler } = await import("./paypal/api/webhook");
    paypalClient.verifyWebhook.mockRejectedValueOnce(new Error("signature"));
    await handler(
      webhookEvent("CHECKOUT.ORDER.COMPLETED") as unknown as NextApiRequest,
      response() as unknown as NextApiResponse
    );
    expect(paypalClient.captureOrder).not.toHaveBeenCalled();
    expect(handlePaymentSuccess).not.toHaveBeenCalled();
  });

  it("the return URL settles through the common path after a confirmed capture, never by itself", async () => {
    const { default: capture } = await import("./paypal/api/capture");

    paypalClient.captureOrder.mockResolvedValue(false);
    paypalClient.isOrderCompleted.mockResolvedValue(false);
    let res = response();
    await capture(
      { method: "GET", query: { bookingUid: "uid-77", token: "ORDER-1" } } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );
    expect(res.redirectedTo).toBe("/booking/uid-77?paypalPaymentStatus=failed");
    expect(handlePaymentSuccess).not.toHaveBeenCalled();

    paypalClient.captureOrder.mockResolvedValue(true);
    res = response();
    await capture(
      { method: "GET", query: { bookingUid: "uid-77", token: "ORDER-1" } } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );
    expect(res.redirectedTo).toBe("/booking/uid-77?paypalPaymentStatus=success");
    expect(handlePaymentSuccess).toHaveBeenCalledTimes(1);
    expect(prismaMock.booking.update).not.toHaveBeenCalled();
    expect(prismaMock.payment.update).not.toHaveBeenCalled();
    // the order must be the one of this booking
    expect(prismaMock.payment.findFirst.mock.calls[0][0].where).toEqual({
      externalId: "ORDER-1",
      bookingId: 77,
      appId: "paypal",
    });
  });

  it("the return URL does not capture an order that belongs to another booking", async () => {
    const { default: capture } = await import("./paypal/api/capture");
    prismaMock.payment.findFirst.mockResolvedValue(null);
    const res = response();
    await capture(
      { method: "GET", query: { bookingUid: "uid-77", token: "ORDER-OTHER" } } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );
    expect(res.redirectedTo).toBe("/booking/uid-77?paypalPaymentStatus=failed");
    expect(paypalClient.captureOrder).not.toHaveBeenCalled();
  });
});
