import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUserSession, count } = vi.hoisted(() => ({ getUserSession: vi.fn(), count: vi.fn() }));

vi.mock("@calcom/features/auth/lib/userFromSessionUtils", () => ({ getUserSession }));
vi.mock("@calcom/prisma", () => ({ prisma: { user: { count } }, default: { user: { count } } }));
vi.mock("@sentry/nextjs", () => ({ setUser: vi.fn() }));

import { router } from "../trpc";
import { isAdminMiddleware } from "./sessionMiddleware";
import { procedure } from "../trpc";

const appRouter = router({
  adminOnly: procedure.use(isAdminMiddleware).query(({ ctx }) => ctx.user.role),
});

function call() {
  // biome-ignore lint/suspicious/noExplicitAny: the middleware under test replaces the context
  return appRouter.createCaller({} as any).adminOnly();
}

describe("isAdminMiddleware", () => {
  beforeEach(() => {
    getUserSession.mockReset();
    count.mockReset();
  });

  it("lets an active admin through without looking at the number of accounts", async () => {
    getUserSession.mockResolvedValue({
      user: { id: 1, role: "ADMIN" },
      session: { user: { role: "ADMIN" } },
    });
    await expect(call()).resolves.toBe("ADMIN");
    expect(count).not.toHaveBeenCalled();
  });

  it("refuses an ordinary user", async () => {
    getUserSession.mockResolvedValue({ user: { id: 2, role: "USER" }, session: { user: { role: "USER" } } });
    await expect(call()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("refuses an admin without 2FA once the instance has more than one account", async () => {
    getUserSession.mockResolvedValue({
      user: { id: 1, role: "USER" },
      session: { user: { role: "INACTIVE_ADMIN" } },
    });
    count.mockResolvedValue(2);
    await expect(call()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("lets the administrator the setup wizard just created finish the setup", async () => {
    getUserSession.mockResolvedValue({
      user: { id: 1, role: "USER" },
      session: { user: { role: "INACTIVE_ADMIN" } },
    });
    count.mockResolvedValue(1);
    await expect(call()).resolves.toBe("ADMIN");
  });
});
