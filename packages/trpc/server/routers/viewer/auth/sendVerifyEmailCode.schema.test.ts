import { describe, expect, it } from "vitest";

import { ZSendVerifyEmailCodeSchema } from "./sendVerifyEmailCode.schema";

describe("ZSendVerifyEmailCodeSchema", () => {
  it("accepts what the booker sends", () => {
    expect(
      ZSendVerifyEmailCodeSchema.safeParse({
        email: "booker@example.com",
        username: "Maria-Luisa de la Fuente y Rodríguez",
        language: "es-419",
        eventTypeId: 5,
      }).success
    ).toBe(true);
  });

  it("refuses free text of arbitrary length in the fields that end up in the mail", () => {
    const base = { email: "booker@example.com", language: "en" };
    expect(ZSendVerifyEmailCodeSchema.safeParse({ ...base, username: "x".repeat(201) }).success).toBe(false);
    expect(
      ZSendVerifyEmailCodeSchema.safeParse({ ...base, email: `${"x".repeat(320)}@example.com` }).success
    ).toBe(false);
    expect(ZSendVerifyEmailCodeSchema.safeParse({ ...base, language: "x".repeat(36) }).success).toBe(false);
  });
});
