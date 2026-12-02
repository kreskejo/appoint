import type { DB } from "@calcom/kysely";
import type { PrismaClient } from "@calcom/prisma";
import type { CompiledQuery } from "kysely";
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from "kysely";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetTeamIdsWithPermission = vi.fn();
vi.mock("@calcom/features/permissions/services/PermissionCheckService", () => ({
  PermissionCheckService: class {
    getTeamIdsWithPermission(...args: unknown[]) {
      return mockGetTeamIdsWithPermission(...args);
    }
  },
}));
vi.mock("@calcom/kysely", () => ({ default: {} }));
vi.mock("@calcom/features/bookings/lib/getAllUserBookings", () => ({ default: vi.fn() }));

import { getBookings } from "./get.handler";

// Real query builder with a driver that never touches a database, so the generated SQL can be inspected.
const createCompilingKysely = () => {
  const executed: CompiledQuery[] = [];
  const db = new Kysely<DB>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (kyselyDb) => new PostgresIntrospector(kyselyDb),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  const originalExecuteQuery = db.executeQuery.bind(db);
  db.executeQuery = (async (query: CompiledQuery) => {
    executed.push(query);
    return originalExecuteQuery(query);
  }) as typeof db.executeQuery;
  return { db, executed };
};

const CLAIMED = "vic2x9085@corp.test";

const prismaFor = (
  self: { emailVerified: Date | null; isPlatformManaged: boolean },
  filterUsers: unknown[] = []
) =>
  ({
    user: {
      findUnique: vi.fn().mockResolvedValue(self),
      findMany: vi.fn().mockResolvedValue(filterUsers),
    },
    eventType: { findMany: vi.fn().mockResolvedValue([]) },
    booking: { findUnique: vi.fn(), groupBy: vi.fn().mockResolvedValue([]) },
    $queryRaw: vi.fn().mockResolvedValue([]),
  }) as unknown as PrismaClient;

const unionFor = async (prisma: PrismaClient, filters: { userIds?: number[] } = {}) => {
  const { db, executed } = createCompilingKysely();
  await getBookings({
    user: { id: 9157, email: CLAIMED, orgId: null },
    prisma,
    kysely: db,
    bookingListingByStatus: ["upcoming"],
    filters,
    take: 10,
    skip: 0,
  });
  return executed[0];
};

describe("getBookings: attendee bookings need a proven e-mail address", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTeamIdsWithPermission.mockResolvedValue([]);
  });

  it("does not look for bookings by the address of an account that only claims it", async () => {
    const query = await unionFor(prismaFor({ emailVerified: null, isPlatformManaged: false }));

    expect(query.sql).toContain('"Booking"."userId" =');
    expect(query.sql).not.toContain('"Attendee"."email"');
    expect(query.parameters).not.toContain(CLAIMED);
  });

  it("does so for a verified account and for a platform-managed user", async () => {
    for (const self of [
      { emailVerified: new Date(), isPlatformManaged: false },
      { emailVerified: null, isPlatformManaged: true },
    ]) {
      const query = await unionFor(prismaFor(self));

      expect(query.sql.match(/"Attendee"\."email" = \$\d+/g)).toHaveLength(2);
      expect(query.parameters).toContain(CLAIMED);
    }
  });

  it("applies the same rule when the account filters by its own user id", async () => {
    const self = { emailVerified: null, isPlatformManaged: false };
    const query = await unionFor(prismaFor(self, [{ email: CLAIMED, ...self }]), { userIds: [9157] });

    expect(query.sql).not.toContain('"Attendee"."email"');
    expect(query.parameters).not.toContain(CLAIMED);
  });

  it("only attributes attendee bookings to team members with a proven address", async () => {
    mockGetTeamIdsWithPermission.mockResolvedValue([7]);

    const query = await unionFor(prismaFor({ emailVerified: new Date(), isPlatformManaged: false }));

    const memberEmailSubqueries = query.sql.match(/select "users"\."email" from "users"/g) ?? [];
    const proofFilters =
      query.sql.match(/\("users"\."emailVerified" is not null or "users"\."isPlatformManaged" = \$\d+\)/g) ??
      [];
    expect(memberEmailSubqueries.length).toBe(2);
    expect(proofFilters).toHaveLength(memberEmailSubqueries.length);
  });
});
