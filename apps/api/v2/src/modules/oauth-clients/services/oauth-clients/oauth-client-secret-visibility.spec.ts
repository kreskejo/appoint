import { OAuthClientsController } from "@/modules/oauth-clients/controllers/oauth-clients/oauth-clients.controller";
import { OAuthClientsService } from "@/modules/oauth-clients/services/oauth-clients/oauth-clients.service";
import { OAuthClientRepository } from "@/modules/oauth-clients/oauth-client.repository";
import { MembershipRoles } from "@/modules/auth/decorators/roles/membership-roles.decorator";
import type { ApiAuthGuardUser } from "@/modules/auth/strategies/api-auth/api-auth.strategy";
import { ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

describe("platform OAuth client secret", () => {
  const client = { id: "client-1", name: "c", secret: "s3cret", organizationId: 4 };
  const service = {
    getOAuthClients: jest.fn().mockResolvedValue([client]),
    getOAuthClientById: jest.fn().mockResolvedValue(client),
  };
  const memberships = { findMembershipByOrgId: jest.fn() };
  const controller = new OAuthClientsController(
    {} as never,
    service as never,
    {} as never,
    memberships as never
  );
  const user = (overrides: Partial<ApiAuthGuardUser> = {}) =>
    ({ id: 20, isSystemAdmin: false, ...overrides }) as ApiAuthGuardUser;

  it("is not returned to a member", async () => {
    memberships.findMembershipByOrgId.mockResolvedValue({ role: "MEMBER", accepted: true });
    const list = await controller.getOAuthClients(4, user());
    const one = await controller.getOAuthClientById("client-1", user());
    expect(list.data).toEqual([{ id: "client-1", name: "c", organizationId: 4 }]);
    expect(one.data).toEqual({ id: "client-1", name: "c", organizationId: 4 });
    expect(JSON.stringify([list, one])).not.toContain("s3cret");
  });

  it("is not returned to an admin whose membership is not accepted", async () => {
    memberships.findMembershipByOrgId.mockResolvedValue({ role: "ADMIN", accepted: false });
    expect(JSON.stringify(await controller.getOAuthClients(4, user()))).not.toContain("s3cret");
  });

  it.each(["ADMIN", "OWNER"])("is returned to an accepted %s", async (role) => {
    memberships.findMembershipByOrgId.mockResolvedValue({ role, accepted: true });
    expect((await controller.getOAuthClients(4, user())).data[0].secret).toBe("s3cret");
    expect((await controller.getOAuthClientById("client-1", user())).data.secret).toBe("s3cret");
  });

  it("lists managed users for admins and owners only", () => {
    const roles = new Reflector().get(
      MembershipRoles,
      OAuthClientsController.prototype.getOAuthClientManagedUsersById
    );
    expect(roles).toEqual(["ADMIN", "OWNER"]);
  });

  describe("creation", () => {
    const repository = { getOrganizationFlags: jest.fn() };
    const clientsService = new OAuthClientsService(
      repository as unknown as OAuthClientRepository,
      {} as never,
      {} as never
    );

    it.each([
      [null],
      [{ isOrganization: false, isPlatform: false }],
      [{ isOrganization: true, isPlatform: false }],
      [{ isOrganization: false, isPlatform: true }],
    ])("is refused for %j", async (flags) => {
      repository.getOrganizationFlags.mockResolvedValue(flags);
      await expect(clientsService.assertPlatformOrganization(1)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("is allowed for a platform organization", async () => {
      repository.getOrganizationFlags.mockResolvedValue({ isOrganization: true, isPlatform: true });
      await expect(clientsService.assertPlatformOrganization(4)).resolves.toBeUndefined();
    });
  });
});
