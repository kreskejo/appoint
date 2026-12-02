// @vitest-environment node
import https from "node:https";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const webpushMock = vi.hoisted(() => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(async () => ({ statusCode: 201 })),
}));
vi.mock("web-push", () => ({ default: webpushMock }));

const subscription = (endpoint: string) => ({ endpoint, keys: { auth: "a", p256dh: "p" } });

describe("web push endpoint (R2B-03)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "public");
    vi.stubEnv("VAPID_PRIVATE_KEY", "private");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    "http://127.0.0.1:9911/internal/push-ssrf?x=1",
    "https://127.0.0.1:8443/admin",
    "https://10.13.37.91/internal",
    "https://169.254.169.254/latest/meta-data/",
    "https://[::1]:6379/",
    "https://localhost/admin",
    "http://fcm.googleapis.com/fcm/send/x",
    "https://user:pw@push.example.com/x",
  ])("does not post to %s", async (endpoint) => {
    const { sendNotification, isPushEndpointAllowed } = await import("./sendNotification");
    expect(isPushEndpointAllowed(endpoint)).toBe(false);
    await sendNotification({ subscription: subscription(endpoint), title: "t", body: "b" });
    expect(webpushMock.sendNotification).not.toHaveBeenCalled();
  });

  it("sends to a push service through the agent that checks the address at connect time, with a timeout", async () => {
    const { sendNotification } = await import("./sendNotification");
    const { SsrfGuardedHttpsAgent } = await import("@calcom/lib/ssrfSafeFetch");
    await sendNotification({
      subscription: subscription("https://fcm.googleapis.com/fcm/send/abc"),
      title: "t",
      body: "b",
    });
    expect(webpushMock.sendNotification).toHaveBeenCalledTimes(1);
    const options = (webpushMock.sendNotification.mock.calls[0] as unknown[])[2] as {
      agent: unknown;
      timeout: number;
    };
    expect(options.agent).toBeInstanceOf(SsrfGuardedHttpsAgent);
    expect(options.agent).toBeInstanceOf(https.Agent);
    expect(options.timeout).toBeGreaterThan(0);
  });
});
