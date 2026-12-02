import { filterReqHeaders } from "@/lib/filterReqHeaders";
import {
  REDACTED,
  isSensitiveKey,
  redactAuthorizationHeader,
  redactDeep,
  redactedJson,
  redactUrl,
} from "@/lib/redact";

describe("log redaction", () => {
  it.each([
    "password",
    "Authorization",
    "cookie",
    "set-cookie",
    "x-cal-secret-key",
    "clientSecret",
    "client_secret",
    "secret",
    "accessToken",
    "access_token",
    "refreshToken",
    "REFRESH_TOKEN",
    "id_token",
    "apiKey",
    "api_key",
    "code",
    "code_verifier",
    "state",
    "key",
    "privateKey",
    "webhookSecret",
  ])("treats %s as sensitive", (key) => {
    expect(isSensitiveKey(key)).toBe(true);
  });

  it.each(["name", "email", "eventTypeId", "start", "status", "keyboard", "codes", "timeZone"])(
    "leaves %s alone",
    (key) => {
      expect(isSensitiveKey(key)).toBe(false);
    }
  );

  it("redacts by key at any depth, in arrays and in strings that hold JSON", () => {
    const input = {
      username: "u@example.net",
      password: "AV2-app-specific-pw",
      data: { clientId: "c1", clientSecret: "JWT-SECRET", tokens: [{ refreshToken: "RT-1", expiresAt: 1 }] },
      responseBody: JSON.stringify({ data: { accessToken: "AT-1", nested: '{"client_secret":"CS-2"}' } }),
      note: "sent with Authorization: Bearer cal_live_123456",
    };
    const text = JSON.stringify(redactDeep(input));
    for (const secret of ["AV2-app-specific-pw", "JWT-SECRET", "RT-1", "AT-1", "CS-2", "cal_live_123456"]) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain("u@example.net");
    expect(text).toContain("c1");
    expect(input.password).toBe("AV2-app-specific-pw");
  });

  it("survives circular structures and bounds the logged length", () => {
    const circular: Record<string, unknown> = { name: "x" };
    circular.self = circular;
    expect(redactedJson(circular)).toContain("[Circular]");
    expect(redactedJson({ list: "a".repeat(100_000) }).length).toBeLessThan(9000);
  });

  it("keeps only the scheme of an Authorization header", () => {
    expect(redactAuthorizationHeader("Bearer cal_541f1add8dad84bf7d4b7e3b99882e67")).toBe(
      `Bearer ${REDACTED}`
    );
    expect(redactAuthorizationHeader("cal_541f1add")).toBe(REDACTED);
    expect(redactAuthorizationHeader(undefined)).toBeUndefined();
  });

  it("does not log credentials among the request headers", () => {
    const logged = JSON.stringify(
      filterReqHeaders({
        authorization: "Bearer cal_541f1add8dad84bf7d4b7e3b99882e67",
        cookie: "next-auth.session-token=SESSION",
        "x-cal-secret-key": "CLIENT-SECRET",
        "x-cal-client-id": "client-1",
        "user-agent": "curl",
      })
    );
    expect(logged).not.toContain("cal_541f1add8dad84bf7d4b7e3b99882e67");
    expect(logged).not.toContain("SESSION");
    expect(logged).not.toContain("CLIENT-SECRET");
    expect(logged).toContain("client-1");
    expect(logged).toContain("Bearer [REDACTED]");
  });

  it("redacts OAuth codes, states and tokens in a logged URL", () => {
    expect(redactUrl("/v2/calendars/google/save?code=4/0AbCD&state=SEALED&scope=email")).toBe(
      `/v2/calendars/google/save?code=${REDACTED}&state=${REDACTED}&scope=email`
    );
    expect(redactUrl("/v2/bookings?take=1")).toBe("/v2/bookings?take=1");
    expect(redactUrl("/v2/me")).toBe("/v2/me");
  });
});
