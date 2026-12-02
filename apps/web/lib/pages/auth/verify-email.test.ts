import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Token = {
  id: number;
  identifier: string;
  token: string;
  expires: Date;
  secondaryEmailId: number | null;
};
type User = {
  id: number;
  email: string;
  emailVerified: Date | null;
  metadata: Record<string, unknown> | null;
  completedOnboarding: boolean;
};

const db = vi.hoisted(() => ({ tokens: [] as Token[], users: [] as User[] }));

vi.mock("@calcom/prisma", () => {
  const prisma = {
    verificationToken: {
      findFirst: vi.fn(async ({ where }: { where: { token: string } }) => {
        return db.tokens.find((row) => row.token === where.token) ?? null;
      }),
      delete: vi.fn(async ({ where }: { where: { id: number } }) => {
        db.tokens = db.tokens.filter((row) => row.id !== where.id);
      }),
    },
    user: {
      findFirst: vi.fn(async ({ where }: { where: { email: string } }) => {
        return db.users.find((row) => row.email === where.email) ?? null;
      }),
      findUnique: vi.fn(async ({ where }: { where: { email: string } }) => {
        return db.users.find((row) => row.email === where.email) ?? null;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Partial<User> }) => {
        Object.assign(db.users.find((row) => row.id === where.id) ?? {}, data);
      }),
    },
    secondaryEmail: { findUnique: vi.fn(async () => null), update: vi.fn() },
  };
  return { default: prisma, prisma };
});
vi.mock("@calcom/features/onboarding/lib/onboarding-path.service", () => ({
  OnboardingPathService: { getGettingStartedPath: vi.fn(async () => "/getting-started") },
}));
vi.mock("@calcom/features/auth/lib/verifyEmail", async () => {
  // only the pure identifier helpers; the rest of the module sends mail
  const prefix = "email-change:";
  return {
    emailChangeTokenIdentifier: ({ emailFrom, emailTo }: { emailFrom: string; emailTo: string }) =>
      `${prefix}${JSON.stringify([emailFrom, emailTo.toLowerCase()])}`,
    parseEmailChangeTokenIdentifier: (identifier: string) => {
      if (!identifier.startsWith(prefix)) return null;
      const [emailFrom, emailTo] = JSON.parse(identifier.slice(prefix.length));
      return { emailFrom, emailTo };
    },
  };
});

import { emailChangeTokenIdentifier } from "@calcom/features/auth/lib/verifyEmail";
import { handler } from "./verify-email";

const call = async (token: string) => {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    redirectedTo: undefined as string | undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    redirect(url: string) {
      this.statusCode = 307;
      this.redirectedTo = url;
      return this;
    },
  };
  await handler({ query: { token } } as unknown as NextApiRequest, res as unknown as NextApiResponse);
  return res;
};

const inOneDay = () => new Date(Date.now() + 24 * 3600_000);
const attacker = () => db.users[0];

describe("GET /api/auth/verify-email", () => {
  beforeEach(() => {
    db.users = [
      { id: 1, email: "attacker@evil.test", emailVerified: null, metadata: null, completedOnboarding: true },
    ];
    db.tokens = [
      // mailed to the attacker's own address at sign-up
      {
        id: 1,
        identifier: "attacker@evil.test",
        token: "signup-token",
        expires: inOneDay(),
        secondaryEmailId: null,
      },
    ];
  });

  it("verifies the address the sign-up token was mailed to, once", async () => {
    const first = await call("signup-token");
    expect(first.statusCode).toBe(307);
    expect(attacker().emailVerified).toBeInstanceOf(Date);

    const second = await call("signup-token");
    expect(second.statusCode).toBe(401);
    expect(db.tokens).toHaveLength(0);
  });

  it("does not confirm a pending change of address with a token of the old address", async () => {
    attacker().metadata = { emailChangeWaitingForVerification: "victim@corp.test" };

    const res = await call("signup-token");

    expect(attacker().email).toBe("attacker@evil.test");
    expect(res.body).not.toEqual({ updatedEmail: "victim@corp.test" });
    expect(attacker().metadata).toEqual({ emailChangeWaitingForVerification: "victim@corp.test" });
  });

  it("confirms the change with the token that was mailed to the new address", async () => {
    attacker().metadata = { emailChangeWaitingForVerification: "new@evil.test" };
    db.tokens.push({
      id: 2,
      identifier: emailChangeTokenIdentifier({ emailFrom: "attacker@evil.test", emailTo: "New@evil.test" }),
      token: "change-token",
      expires: inOneDay(),
      secondaryEmailId: null,
    });

    const res = await call("change-token");

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ updatedEmail: "new@evil.test" });
    expect(attacker().email).toBe("new@evil.test");
    expect(attacker().emailVerified).toBeInstanceOf(Date);
    expect(db.tokens.map((row) => row.token)).toEqual(["signup-token"]);
  });

  it("refuses a change token once the pending change points to another address", async () => {
    db.tokens.push({
      id: 2,
      identifier: emailChangeTokenIdentifier({ emailFrom: "attacker@evil.test", emailTo: "own@evil.test" }),
      token: "change-token",
      expires: inOneDay(),
      secondaryEmailId: null,
    });
    // requested for an address the attacker owns, then switched to the victim's
    attacker().metadata = { emailChangeWaitingForVerification: "victim@corp.test" };

    const res = await call("change-token");

    expect(res.statusCode).toBe(401);
    expect(attacker().email).toBe("attacker@evil.test");
    expect(db.tokens.map((row) => row.token)).toEqual(["signup-token"]);
  });

  it("refuses expired and unknown tokens", async () => {
    db.tokens[0].expires = new Date(Date.now() - 1);
    expect((await call("signup-token")).statusCode).toBe(401);
    expect((await call("nope")).statusCode).toBe(401);
    expect(attacker().emailVerified).toBeNull();
  });
});
