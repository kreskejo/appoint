import { afterEach, describe, expect, it, vi } from "vitest";

class MockPrismaKnownRequestError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = "PrismaClientKnownRequestError";
    this.code = code;
  }
}

describe("redactError", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("./constants");
  });

  it("returns non-Error values as-is", async () => {
    const { redactError } = await import("./redactError");
    expect(redactError("string-error")).toBe("string-error");
    expect(redactError(null)).toBeNull();
    expect(redactError(undefined)).toBeUndefined();
  });

  it("returns generic non-Prisma errors unchanged", async () => {
    const { redactError } = await import("./redactError");
    const error = new Error("Standard application error");
    expect(redactError(error)).toBe(error);
  });

  it("redacts the message but preserves the Prisma code in production", async () => {
    vi.resetModules();
    vi.doMock("./constants", () => ({ IS_PRODUCTION: true }));
    const { redactError } = await import("./redactError");

    const error = new MockPrismaKnownRequestError("Unique constraint failed on (`uid`)", "P2002");
    const result = redactError(error) as Error & { code?: string };

    expect(result.message).toBe("An error occurred while querying the database.");
    expect(result.message).not.toContain("uid");
    expect(result.code).toBe("P2002");
  });

  it("does not redact Prisma errors outside production", async () => {
    vi.resetModules();
    vi.doMock("./constants", () => ({ IS_PRODUCTION: false }));
    const { redactError } = await import("./redactError");

    const error = new MockPrismaKnownRequestError("Unique constraint failed on (`uid`)", "P2002");
    expect(redactError(error)).toBe(error);
  });
});
