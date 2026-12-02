import type { Session } from "next-auth";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dbUser = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

vi.mock("@calcom/prisma", () => ({ default: {}, prisma: {} }));
vi.mock("@calcom/features/users/repositories/UserRepository", () => ({
  UserRepository: class {
    findUnlockedUserForSession() {
      return Promise.resolve(dbUser.current);
    }
    enrichUserWithTheProfile({ user }: { user: Record<string, unknown> }) {
      return Promise.resolve({ ...user, profile: null });
    }
  },
}));
vi.mock("@calcom/features/profile/repositories/ProfileRepository", () => ({
  ProfileRepository: { findByUserIdAndProfileId: vi.fn() },
}));

import { getUserSession } from "./userFromSessionUtils";

const sessionWithRole = (role: string) => ({ upId: "usr-13", user: { id: 13, role } }) as unknown as Session;

describe("getUserSession: role of the request user", () => {
  beforeEach(() => {
    dbUser.current = {
      id: 13,
      uuid: "u",
      email: "admin@example.com",
      username: "admin",
      role: "ADMIN",
      metadata: {},
    };
  });

  it("is not ADMIN while the session is INACTIVE_ADMIN, although the stored role is", async () => {
    const { user } = await getUserSession({ session: sessionWithRole("INACTIVE_ADMIN") });

    expect(user?.role).toBe("USER");
  });

  it("is the stored role otherwise", async () => {
    expect((await getUserSession({ session: sessionWithRole("ADMIN") })).user?.role).toBe("ADMIN");

    dbUser.current.role = "USER";
    expect((await getUserSession({ session: sessionWithRole("USER") })).user?.role).toBe("USER");
  });
});
