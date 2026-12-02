import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { id: string; email: string; expires: Date; tokenHash: string | null };

const db = vi.hoisted(() => ({ rows: [] as Row[], nextId: 1 }));

vi.mock("@calcom/prisma", () => {
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([field, condition]) => {
      const value = row[field as keyof Row];
      if (condition && typeof condition === "object" && "gt" in condition) {
        return (value as Date) > (condition as { gt: Date }).gt;
      }
      return value === condition;
    });
  const resetPasswordRequest = {
    create: vi.fn(async ({ data }: { data: Omit<Row, "id"> }) => {
      // like Prisma's cuid(): time, counter, nothing secret
      const row = { tokenHash: null, ...data, id: `cmwyrvi8u${String(db.nextId++).padStart(4, "0")}07wc` };
      db.rows.push(row);
      return row;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Partial<Row> }) => {
      const hit = db.rows.filter((row) => matches(row, where));
      hit.forEach((row) => Object.assign(row, data));
      return { count: hit.length };
    }),
    findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
      return db.rows.find((row) => matches(row, where)) ?? null;
    }),
    count: vi.fn(async () => 0),
  };
  const prisma = { resetPasswordRequest };
  return { default: prisma, prisma };
});
vi.mock("@calcom/i18n/server", () => ({ getTranslation: vi.fn() }));

import {
  createPasswordReset,
  findValidPasswordResetRequest,
  hashPasswordResetToken,
} from "./passwordResetRequest";

const tokenOf = (link: string) => link.split("/auth/forgot-password/")[1];

describe("password reset requests", () => {
  beforeEach(() => {
    db.rows = [];
    db.nextId = 1;
  });

  it("puts a random 256-bit token into the link, not the row id", async () => {
    const link = await createPasswordReset("victim@example.com");
    const token = tokenOf(link);

    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(link).not.toContain(db.rows[0].id);
    expect(tokenOf(await createPasswordReset("other@example.com"))).not.toBe(token);
  });

  it("stores only the SHA-256 of the token", async () => {
    const token = tokenOf(await createPasswordReset("victim@example.com"));

    expect(db.rows[0].tokenHash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(db.rows[0].tokenHash).toBe(hashPasswordResetToken(token));
    expect(JSON.stringify(db.rows)).not.toContain(token);
  });

  it("finds the request by token and refuses the row id (the predictable value)", async () => {
    const token = tokenOf(await createPasswordReset("victim@example.com"));

    expect(await findValidPasswordResetRequest(token)).toMatchObject({ email: "victim@example.com" });
    expect(await findValidPasswordResetRequest(db.rows[0].id)).toBeNull();
    expect(await findValidPasswordResetRequest(db.rows[0].tokenHash)).toBeNull();
  });

  it("never matches requests created before links carried a token", async () => {
    db.rows.push({
      id: "cmwyrvi8u000j07wc9bm1qxtv",
      email: "victim@example.com",
      expires: new Date(Date.now() + 3600_000),
      tokenHash: null,
    });

    expect(await findValidPasswordResetRequest("cmwyrvi8u000j07wc9bm1qxtv")).toBeNull();
    for (const value of [undefined, null, "", { not: null }, ["a"], "x".repeat(300)]) {
      expect(await findValidPasswordResetRequest(value)).toBeNull();
    }
  });

  it("refuses an expired request", async () => {
    const token = tokenOf(await createPasswordReset("victim@example.com"));
    db.rows[0].expires = new Date(Date.now() - 1);

    expect(await findValidPasswordResetRequest(token)).toBeNull();
  });

  it("invalidates the earlier request when a new one is made", async () => {
    const first = tokenOf(await createPasswordReset("victim@example.com"));
    const second = tokenOf(await createPasswordReset("victim@example.com"));

    expect(await findValidPasswordResetRequest(first)).toBeNull();
    expect(await findValidPasswordResetRequest(second)).not.toBeNull();
  });
});
