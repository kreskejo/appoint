import { describe, expect, it } from "vitest";
import { readOAuthTicketReturnUrl, sealOAuthConfirmation } from "./oauthConnectConfirmation";

const env = { CALENDSO_ENCRYPTION_KEY: "test-key-0123456789" };
const now = 1_800_000_000_000;
// Sealed by the API's `sealOAuthTicket` with the key and the time above. It keeps the two
// implementations of the format from drifting apart; the API's tests hold the counterpart.
const TICKET_FROM_API =
  "v1.GFuuo5kSKtfvPzpfL0vK6fbStzaQILnk5PCLHdjJh-qjXh7CPIf4Do-gozUFm2vth4TVoTSlPYzJj3n-beJDHDNGu8-QrDKinDv1mzUFCH8P7JH7KjdOskO4Af3yLBuZ8E_uNwwqKJYgJ6BRx5ePwfIrGhm7r7EzPMHVSKf9LsrKPVAvQnH8vZTirJNHZDJ0yh_SMo7R2uz_vS3h";

describe("sign-in confirmation for the API's connect flows", () => {
  it("reads the callback address out of a ticket the API sealed", () => {
    expect(readOAuthTicketReturnUrl(TICKET_FROM_API, now + 1000, env)).toBe(
      "https://api.example.org/v2/calendars/google/save"
    );
  });

  it("gives no address for a ticket that expired, was altered, or was sealed with another key", () => {
    expect(readOAuthTicketReturnUrl(TICKET_FROM_API, now + 16 * 60 * 1000, env)).toBeNull();
    const at = Math.floor(TICKET_FROM_API.length / 2);
    const altered =
      TICKET_FROM_API.slice(0, at) + (TICKET_FROM_API[at] === "A" ? "B" : "A") + TICKET_FROM_API.slice(at + 1);
    expect(readOAuthTicketReturnUrl(altered, now, env)).toBeNull();
    expect(readOAuthTicketReturnUrl(TICKET_FROM_API, now, { CALENDSO_ENCRYPTION_KEY: "another-key" })).toBeNull();
    expect(readOAuthTicketReturnUrl("https://evil.example/", now, env)).toBeNull();
    expect(readOAuthTicketReturnUrl(null, now, env)).toBeNull();
  });

  it("does not take its own confirmation for a ticket", () => {
    const confirmation = sealOAuthConfirmation(42, TICKET_FROM_API, now, env);
    expect(readOAuthTicketReturnUrl(confirmation, now, env)).toBeNull();
    // The user id must not be readable. The ciphertext is random, so looking for "42" in the encoded
    // text fails by chance; look for the plain field in the decoded bytes instead.
    const bytes = Buffer.from(confirmation.slice("v1.".length), "base64url").toString("latin1");
    expect(bytes).not.toContain('\\"u\\":42');
  });
});
