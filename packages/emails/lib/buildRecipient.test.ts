import { createTransport } from "nodemailer";
import { describe, expect, it } from "vitest";

import { buildRecipient } from "./buildRecipient";

/** Builds the message the way the real transport does and returns the SMTP recipients plus the To header. */
const compose = async (to: ReturnType<typeof buildRecipient>) => {
  const info = await createTransport({ streamTransport: true, buffer: true, newline: "unix" }).sendMail({
    from: "Appoint <notifications@example.com>",
    to,
    subject: "s",
    text: "t",
  });
  const raw = (info.message as Buffer).toString();
  const header = raw.slice(0, raw.indexOf("\n\n"));
  const toHeader = /^To: (.*(?:\n[ \t].*)*)/m.exec(header)?.[1] ?? "";
  return { rcpt: info.envelope.to, toHeader };
};

describe("buildRecipient", () => {
  it("turns `name <address>` into an address object", () => {
    expect(buildRecipient("Pro Example <pro@example.com>")).toEqual({
      name: "Pro Example",
      address: "pro@example.com",
    });
  });

  it("returns address-only values unchanged", () => {
    expect(buildRecipient("pro@example.com")).toBe("pro@example.com");
    expect(buildRecipient("a@example.com,b@example.com")).toBe("a@example.com,b@example.com");
    expect(buildRecipient("")).toBe("");
  });

  it("does not let an address inside the name become a recipient (E4, PoC 1)", async () => {
    const recipient = buildRecipient("Eve <e1hidden@victim.test>, Bob <e1a@attacker.test>");

    expect(recipient).toEqual({ name: "Eve e1hidden@victim.test Bob", address: "e1a@attacker.test" });

    const { rcpt, toHeader } = await compose(recipient);
    expect(rcpt).toEqual(["e1a@attacker.test"]);
    expect(toHeader).not.toContain("<e1hidden@victim.test>");
    expect(toHeader).toContain("<e1a@attacker.test>");
  });

  it("does not let a name with line breaks redirect the mail", async () => {
    const recipient = buildRecipient(
      "Vic\r\nBcc: x@evil.test\n<e12second@corp.test>, <b>x</b> <e12a@attacker.test>"
    );

    const { rcpt, toHeader } = await compose(recipient);
    expect(rcpt).toEqual(["e12a@attacker.test"]);
    expect(toHeader).not.toMatch(/[<,]\s*e12second@corp\.test>/);
    expect(typeof recipient === "object" && /[\r\n<>,;"]/.test(recipient.name)).toBe(false);
  });

  it("keeps quotes, group syntax and comments in the name from being parsed", async () => {
    for (const name of [
      '"a" <x@evil.test>, "b',
      "Group: x@evil.test, y@evil.test;",
      "x@evil.test, y@evil.test",
      "(x@evil.test) <y@evil.test",
      "<x@evil.test>",
    ]) {
      const { rcpt } = await compose(buildRecipient(`${name} <real@example.com>`));
      expect(rcpt).toEqual(["real@example.com"]);
    }
  });

  it("caps the length of the display name", () => {
    const recipient = buildRecipient(`${"a".repeat(20000)} <real@example.com>`);
    expect(recipient).toEqual({ name: "a".repeat(200), address: "real@example.com" });
  });
});
