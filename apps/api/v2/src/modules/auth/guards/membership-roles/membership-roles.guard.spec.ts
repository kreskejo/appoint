import { ForbiddenException } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import type { Reflector } from "@nestjs/core";

jest.mock("@calcom/platform-libraries", () => ({}), { virtual: true });
jest.mock("@/modules/memberships/memberships.repository", () => ({ MembershipsRepository: class {} }));
jest.mock("@/modules/users/services/users.service", () => ({ UsersService: class {} }));

import { MembershipRolesGuard } from "@/modules/auth/guards/membership-roles/membership-roles.guard";

describe("MembershipRolesGuard", () => {
  function setup(opts: {
    allowedRoles?: string[];
    membership?: { role: string; accepted: boolean } | null;
    user?: object;
    organizationId?: number | null;
  }) {
    const reflector = { get: jest.fn().mockReturnValue(opts.allowedRoles) } as unknown as Reflector;
    const membershipsRepository = {
      findMembershipByOrgId: jest.fn().mockResolvedValue(opts.membership ?? null),
    };
    const usersService = { getUserMainOrgId: jest.fn().mockReturnValue(null) };
    const request = {
      user: opts.user ?? { id: 5, isSystemAdmin: false },
      organizationId: opts.organizationId === undefined ? 100 : opts.organizationId,
    };
    const context = {
      getHandler: () => () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    const guard = new MembershipRolesGuard(reflector, membershipsRepository as never, usersService as never);
    return { guard, context, membershipsRepository };
  }

  it("lets a route without the decorator pass", async () => {
    const { guard, context } = setup({ allowedRoles: undefined });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it("refuses a plain member on a route reserved for admins and owners", async () => {
    const { guard, context, membershipsRepository } = setup({
      allowedRoles: ["ADMIN", "OWNER"],
      membership: { role: "MEMBER", accepted: true },
    });
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    expect(membershipsRepository.findMembershipByOrgId).toHaveBeenCalledWith(100, 5);
  });

  it("refuses a caller who is not in the organization", async () => {
    const { guard, context } = setup({ allowedRoles: ["ADMIN", "OWNER", "MEMBER"], membership: null });
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it("refuses an invitation that was not accepted", async () => {
    const { guard, context } = setup({
      allowedRoles: ["ADMIN", "OWNER"],
      membership: { role: "ADMIN", accepted: false },
    });
    await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
  });

  it("leaves a request without an organization to the checks that follow", async () => {
    const { guard, context, membershipsRepository } = setup({
      allowedRoles: ["ADMIN"],
      organizationId: null,
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(membershipsRepository.findMembershipByOrgId).not.toHaveBeenCalled();
  });

  it("lets an admin of the organization pass", async () => {
    const { guard, context } = setup({
      allowedRoles: ["ADMIN", "OWNER"],
      membership: { role: "ADMIN", accepted: true },
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it("lets a system admin pass", async () => {
    const { guard, context } = setup({ allowedRoles: ["OWNER"], user: { id: 1, isSystemAdmin: true } });
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });
});
