import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  user: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
}));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock }));

const stripe = vi.hoisted(() => ({ getCustomerAndCheckoutSession: vi.fn() }));
vi.mock("@calcom/app-store/stripepayment/lib/getCustomerAndCheckoutSession", () => stripe);
vi.mock("@calcom/features/auth/lib/sendVerificationRequest", () => ({ default: vi.fn() }));
vi.mock("../../lib/VerificationTokenService", () => ({
  VerificationTokenService: { create: vi.fn(async () => "token") },
}));
vi.mock("@calcom/lib/server/defaultHandler", () => ({ defaultHandler: (handlers: unknown) => handlers }));
vi.mock("@calcom/lib/server/defaultResponder", () => ({ defaultResponder: (fn: unknown) => fn }));

const webapp = process.env.NEXT_PUBLIC_WEBAPP_URL as string;

const run = async (callbackUrl: string) => {
  const mod = (await import("../paymentCallback")) as unknown as {
    default: { GET: Promise<{ default: Function }> };
  };
  const handler = (await mod.default.GET).default;
  let location = "";
  const res = {
    redirect(url: string) {
      location = url;
      return { end: () => undefined };
    },
  };
  await handler(
    {
      query: { callbackUrl, checkoutSessionId: "cs_test_1" },
      url: "/x",
      method: "GET",
    } as unknown as NextApiRequest,
    res as unknown as NextApiResponse
  );
  return location;
};

describe("Stripe paymentCallback (AS-13)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stripe.getCustomerAndCheckoutSession.mockResolvedValue({
      stripeCustomer: { id: "cus_attacker", email: "victim@example.com", metadata: { username: "premium" } },
      checkoutSession: { payment_status: "unpaid", metadata: { userId: "7" } },
    });
    prismaMock.user.findUnique.mockResolvedValue({
      id: 7,
      email: "attacker@example.com",
      locale: "en",
      metadata: {},
    });
    prismaMock.user.findFirst.mockResolvedValue({
      id: 1,
      email: "victim@example.com",
      locale: "en",
      metadata: {},
    });
  });

  it.each([
    "https://evil.example/phish",
    "//evil.example/phish",
    "@evil.example/phish",
    "https://evil.example@x/",
  ])("does not redirect to %s", async (callbackUrl) => {
    const location = await run(callbackUrl);
    expect(new URL(location).origin).toBe(new URL(webapp).origin);
  });

  it("keeps redirecting to pages of this instance", async () => {
    const location = new URL(await run("/auth/verify"));
    expect(location.origin + location.pathname).toBe(`${webapp}/auth/verify`);
    expect(location.searchParams.get("paymentStatus")).toBe("unpaid");
  });

  it("takes the account from the checkout session, not from the e-mail address of the Stripe customer", async () => {
    stripe.getCustomerAndCheckoutSession.mockResolvedValue({
      stripeCustomer: { id: "cus_attacker", email: "victim@example.com", metadata: { username: "premium" } },
      checkoutSession: { payment_status: "paid", metadata: { userId: "7" } },
    });

    const location = new URL(await run("/auth/verify"));

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 7 } }));
    expect(prismaMock.user.update.mock.calls[0][0].where).toEqual({ id: 7 });
    expect(location.searchParams.get("email")).toBe("attacker@example.com");
    for (const call of prismaMock.user.findFirst.mock.calls) {
      expect(call[0].where).not.toHaveProperty("email");
    }
  });
});
