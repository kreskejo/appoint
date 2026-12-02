import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import { getSafeGreetingName } from "../lib/getSafeGreetingName";
import AttendeeVerifyEmail from "./attendee-verify-email";

class TestAttendeeVerifyEmail extends AttendeeVerifyEmail {
  public getPayload() {
    return this.getNodeMailerPayload();
  }
}

const language = ((key: string, vars?: Record<string, unknown>) => {
  if (key === "hi_user_name") return `Hi ${String(vars?.name)}`;
  if (key === "hi") return "Hi";
  return key;
}) as unknown as TFunction;

const build = (name: string | undefined) =>
  new TestAttendeeVerifyEmail({
    language,
    user: { name, email: "e13victim@corp.test" },
    verificationEmailCode: "957581",
    isVerifyingEmail: true,
  }).getPayload();

describe("getSafeGreetingName", () => {
  it("keeps ordinary names", () => {
    expect(getSafeGreetingName("Pro Example")).toBe("Pro Example");
    expect(getSafeGreetingName("  Zoë   O'Neill-Müller ")).toBe("Zoë O'Neill-Müller");
    expect(getSafeGreetingName("J. R. Smith")).toBe("J. R. Smith");
    expect(getSafeGreetingName("山田 太郎")).toBe("山田 太郎");
    expect(getSafeGreetingName("pro-user_1")).toBe("pro-user_1");
  });

  it("drops everything that is not a short single-line name", () => {
    expect(getSafeGreetingName(undefined)).toBe("");
    expect(getSafeGreetingName(null)).toBe("");
    expect(getSafeGreetingName("colleague.\n\nYour account was locked")).toBe("");
    expect(getSafeGreetingName("a\rb")).toBe("");
    expect(getSafeGreetingName("a".repeat(65))).toBe("");
    expect(getSafeGreetingName("unlock at https://evil.test/x")).toBe("");
    expect(getSafeGreetingName("unlock at evil.test now")).toBe("");
    expect(getSafeGreetingName("go to www.evil.test")).toBe("");
    expect(getSafeGreetingName("Vic <e12second@corp.test>, x")).toBe("");
    expect(getSafeGreetingName("mail it@evil")).toBe("");
  });
});

describe("AttendeeVerifyEmail - the unauthenticated verification-code mail", () => {
  it("does not carry free text of the requester (E5)", async () => {
    const payload = await build(
      "colleague.\n\nYour Appoint account was locked after unusual sign-ins. Unlock it within 24 hours at https://evil.test/e13/unlock - the code below is only needed afterwards. Regards - IT Security"
    );

    for (const part of [payload.html, payload.text, payload.to]) {
      expect(part).not.toContain("evil.test");
      expect(part).not.toContain("locked");
      expect(part).not.toContain("IT Security");
    }
    expect(payload.text).toContain("Hi,");
    expect(payload.html).toContain("Hi!");
    expect(payload.html).toContain("957581");
    expect(payload.to).toBe(" <e13victim@corp.test>");
  });

  it("does not put an address from the name into the To header (E4, PoC 2)", async () => {
    const payload = await build("Vic <e12second@corp.test>, x");

    expect(payload.to).toBe(" <e13victim@corp.test>");
    expect(payload.html).not.toContain("e12second");
  });

  it("still greets with an ordinary name", async () => {
    const payload = await build("Pro Example");

    expect(payload.to).toBe("Pro Example <e13victim@corp.test>");
    expect(payload.text).toContain("Hi Pro Example,");
    expect(payload.html).toContain("Hi Pro Example!");
  });
});
