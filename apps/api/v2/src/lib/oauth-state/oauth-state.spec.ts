import { BadRequestException } from "@nestjs/common";
import {
  openOAuthConfirmation,
  openOAuthState,
  openOAuthTicket,
  sealOAuthConfirmation,
  sealOAuthState,
  sealOAuthTicket,
} from "@/lib/oauth-state/oauth-state";

describe("OAuth state", () => {
  const env = { CALENDSO_ENCRYPTION_KEY: "test-key-0123456789" };
  const plain = JSON.stringify({ accessToken: "secret-token", origin: "https://appoint.example.org" });
  const now = 1_800_000_000_000;

  it("round-trips", () => {
    expect(openOAuthState(sealOAuthState(plain, now, env), now + 1000, env)).toBe(plain);
  });

  it("does not show the access token", () => {
    const sealed = sealOAuthState(plain, now, env);
    expect(sealed).not.toContain("secret-token");
    expect(Buffer.from(sealed.slice(3), "base64url").toString("latin1")).not.toContain("secret-token");
  });

  it("refuses a state the server did not issue", () => {
    expect(() => openOAuthState(plain, now, env)).toThrow(BadRequestException);
    expect(() => openOAuthState("accessToken=x&origin=https://evil.example.com", now, env)).toThrow(
      BadRequestException
    );
    expect(() => openOAuthState("", now, env)).toThrow(BadRequestException);
    expect(() => openOAuthState(undefined, now, env)).toThrow(BadRequestException);
  });

  it("refuses a state that was altered", () => {
    const sealed = sealOAuthState(plain, now, env);
    // Change one character in the middle to a different one. Comparing with the character that is there keeps
    // the test from passing an unchanged string in one of 64 runs.
    const at = Math.floor(sealed.length / 2);
    const flipped = sealed.slice(0, at) + (sealed[at] === "A" ? "B" : "A") + sealed.slice(at + 1);
    expect(flipped).not.toBe(sealed);
    expect(() => openOAuthState(flipped, now, env)).toThrow(BadRequestException);
  });

  it("refuses a state sealed with another key", () => {
    const sealed = sealOAuthState(plain, now, { CALENDSO_ENCRYPTION_KEY: "another-key" });
    expect(() => openOAuthState(sealed, now, env)).toThrow(BadRequestException);
  });

  it("refuses an expired state", () => {
    const sealed = sealOAuthState(plain, now, env);
    expect(() => openOAuthState(sealed, now + 16 * 60 * 1000, env)).toThrow(BadRequestException);
  });
});

describe("OAuth ticket and sign-in confirmation", () => {
  const env = { CALENDSO_ENCRYPTION_KEY: "test-key-0123456789" };
  const now = 1_800_000_000_000;
  const ticket = { r: "https://api.example.org/v2/calendars/google/save", q: { code: "c", state: "v1.x" } };

  it("round-trips a ticket and hides what it holds", () => {
    const sealed = sealOAuthTicket(ticket, now, env);
    expect(openOAuthTicket(sealed, now + 1000, env)).toEqual(ticket);
    expect(Buffer.from(sealed.slice(3), "base64url").toString("latin1")).not.toContain("calendars");
  });

  it("names the user the confirmation was made for", () => {
    const sealed = sealOAuthTicket(ticket, now, env);
    expect(openOAuthConfirmation(sealOAuthConfirmation(42, sealed, now, env), sealed, now + 1000, env)).toBe(42);
  });

  it("refuses a confirmation for another ticket", () => {
    const sealed = sealOAuthTicket(ticket, now, env);
    const another = sealOAuthTicket(ticket, now, env);
    expect(another).not.toBe(sealed);
    expect(() => openOAuthConfirmation(sealOAuthConfirmation(42, another, now, env), sealed, now, env)).toThrow(
      BadRequestException
    );
  });

  it("keeps the three kinds of sealed value apart", () => {
    const state = sealOAuthState("{}", now, env);
    const sealed = sealOAuthTicket(ticket, now, env);
    const confirmation = sealOAuthConfirmation(42, sealed, now, env);
    expect(() => openOAuthTicket(state, now, env)).toThrow(BadRequestException);
    expect(() => openOAuthState(sealed, now, env)).toThrow(BadRequestException);
    expect(() => openOAuthState(confirmation, now, env)).toThrow(BadRequestException);
    expect(() => openOAuthConfirmation(state, sealed, now, env)).toThrow(BadRequestException);
    expect(() => openOAuthConfirmation(sealed, sealed, now, env)).toThrow(BadRequestException);
  });

  it("refuses an expired ticket and an expired confirmation", () => {
    const sealed = sealOAuthTicket(ticket, now, env);
    const later = now + 16 * 60 * 1000;
    expect(() => openOAuthTicket(sealed, later, env)).toThrow(BadRequestException);
    expect(() => openOAuthConfirmation(sealOAuthConfirmation(42, sealed, now, env), sealed, later, env)).toThrow(
      BadRequestException
    );
  });

  it("opens a confirmation the web app sealed", () => {
    // Both values were made with the key and the time above: the ticket by `sealOAuthTicket` here, the
    // confirmation for user 42 by `sealOAuthConfirmation` of the web app (apps/web/lib/oauthConnectConfirmation.ts).
    // The web app's tests hold the same ticket, so the two implementations cannot drift apart unnoticed.
    const ticketFromApi =
      "v1.GFuuo5kSKtfvPzpfL0vK6fbStzaQILnk5PCLHdjJh-qjXh7CPIf4Do-gozUFm2vth4TVoTSlPYzJj3n-beJDHDNGu8-QrDKinDv1mzUFCH8P7JH7KjdOskO4Af3yLBuZ8E_uNwwqKJYgJ6BRx5ePwfIrGhm7r7EzPMHVSKf9LsrKPVAvQnH8vZTirJNHZDJ0yh_SMo7R2uz_vS3h";
    const confirmationFromWebApp =
      "v1.MQZuRM1q7koroTAu9WK65JyQlct0eF5mUBUqHNXIt3vcJp_ZjKojzn7Aq7wT9WpjrcHcDMx-bxeByUAcB-S5TlLBM6Dvpi9ZfIr_F5argTkCVSN-xzTcrKqgZPGzYWGpNSzjQ7NFGDcoBGlEjmHEaEd2sZWpdQ";
    expect(openOAuthTicket(ticketFromApi, now, env)).toEqual(ticket);
    expect(openOAuthConfirmation(confirmationFromWebApp, ticketFromApi, now, env)).toBe(42);
  });
});
