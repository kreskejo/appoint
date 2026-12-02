import { beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.fn(
  (_payload: Record<string, unknown>, callback: (err: Error | null, info: unknown) => void) =>
    callback(null, {})
);

vi.mock("nodemailer", () => ({
  createTransport: vi.fn(() => ({ sendMail })),
}));

vi.mock("@calcom/prisma", () => ({ prisma: {}, default: {} }));

vi.mock("@calcom/features/flags/features.repository", () => ({
  FeaturesRepository: class {
    checkIfFeatureIsEnabledGlobally() {
      return Promise.resolve(false);
    }
  },
}));

vi.mock("@calcom/lib/serverConfig", () => ({
  serverConfig: { transport: {}, from: "notifications@example.com", headers: {} },
}));

import BaseEmail from "./_base-email";

class TestEmail extends BaseEmail {
  constructor(private readonly to: string) {
    super();
  }

  protected async getNodeMailerPayload() {
    return { from: "Appoint <notifications@example.com>", to: this.to, subject: "Subject", html: "<p>x</p>" };
  }
}

describe("BaseEmail.sendEmail - recipient", () => {
  beforeEach(() => {
    sendMail.mockClear();
    vi.stubEnv("INTEGRATION_TEST_MODE", "");
  });

  it("hands nodemailer an address object so the display name is never parsed for addresses", async () => {
    await new TestEmail("Eve <e1hidden@victim.test>, Bob <e1a@attacker.test>").sendEmail();

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toEqual({
      name: "Eve e1hidden@victim.test Bob",
      address: "e1a@attacker.test",
    });
  });

  it("propagates an SMTP rejection for checkpointed deliveries", async () => {
    sendMail.mockImplementationOnce((_payload, callback) => callback(new Error("SMTP unavailable"), null));
    await expect(new TestEmail("a@example.com").sendEmail({ throwOnError: true })).rejects.toThrow(
      "SMTP unavailable"
    );
  });

  it("keeps address-only recipients as they are", async () => {
    await new TestEmail("a@example.com,b@example.com").sendEmail();

    expect(sendMail.mock.calls[0][0].to).toBe("a@example.com,b@example.com");
  });
});
