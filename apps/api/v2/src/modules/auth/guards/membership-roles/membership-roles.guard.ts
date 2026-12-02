import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { MembershipRoles } from "@/modules/auth/decorators/roles/membership-roles.decorator";
import type { ApiAuthGuardRequest } from "@/modules/auth/strategies/api-auth/api-auth.strategy";
import { MembershipsRepository } from "@/modules/memberships/memberships.repository";
import { UsersService } from "@/modules/users/services/users.service";

/**
 * Enforces `@MembershipRoles([...])`: the caller must hold one of the listed roles in the
 * organization the request runs in. Routes carried the decorator without any guard reading it, so
 * a plain member could do what the decorator reserved for admins and owners.
 */
@Injectable()
export class MembershipRolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly membershipsRepository: MembershipsRepository,
    private readonly usersService: UsersService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const allowedRoles = this.reflector.get(MembershipRoles, context.getHandler());
    if (!allowedRoles?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<ApiAuthGuardRequest>();
    const user = request.user;
    if (!user) {
      throw new ForbiddenException("MembershipRolesGuard - No user associated with the request.");
    }
    if (user.isSystemAdmin) {
      return true;
    }

    const organizationId = request.organizationId || this.usersService.getUserMainOrgId(user);
    // Every route this guard sits on also requires an organization further down (OAuthClientGuard
    // answers 403, the GetOrgId parameter 401). Without one there is no role to check, and those
    // checks keep their answers.
    if (!organizationId) {
      return true;
    }

    const membership = await this.membershipsRepository.findMembershipByOrgId(
      Number(organizationId),
      user.id
    );
    const allowed = Boolean(
      membership?.accepted && (allowedRoles as readonly string[]).includes(membership.role)
    );
    if (!allowed) {
      throw new ForbiddenException(
        `MembershipRolesGuard - user with id=${user.id} needs one of the roles ${allowedRoles.join(
          ", "
        )} in organization with id=${organizationId}.`
      );
    }

    return true;
  }
}
