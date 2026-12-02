import { MembershipRolesGuard } from "@/modules/auth/guards/membership-roles/membership-roles.guard";
import { SUCCESS_STATUS } from "@calcom/platform-constants";
import { MembershipRole } from "@calcom/platform-libraries";
import { CreateOAuthClientInput, Pagination, UpdateOAuthClientInput } from "@calcom/platform-types";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  ApiExcludeEndpoint,
  ApiHeader,
  ApiOperation,
  ApiTags,
  ApiCreatedResponse as DocsCreatedResponse,
} from "@nestjs/swagger";
import { API_VERSIONS_VALUES } from "@/lib/api-versions";
import { API_KEY_HEADER } from "@/lib/docs/headers";
import { GetOrgId } from "@/modules/auth/decorators/get-org-id/get-org-id.decorator";
import { GetUser } from "@/modules/auth/decorators/get-user/get-user.decorator";
import type { ApiAuthGuardUser } from "@/modules/auth/strategies/api-auth/api-auth.strategy";
import { MembershipsRepository } from "@/modules/memberships/memberships.repository";
import { withoutClientSecret } from "@/modules/oauth-clients/services/oauth-clients/oauth-client-secret-visibility";
import { MembershipRoles } from "@/modules/auth/decorators/roles/membership-roles.decorator";
import { ApiAuthGuard } from "@/modules/auth/guards/api-auth/api-auth.guard";
import { GetManagedUsersOutput } from "@/modules/oauth-clients/controllers/oauth-client-users/outputs/get-managed-users.output";
import { CreateOAuthClientResponseDto } from "@/modules/oauth-clients/controllers/oauth-clients/responses/CreateOAuthClientResponse.dto";
import { GetOAuthClientResponseDto } from "@/modules/oauth-clients/controllers/oauth-clients/responses/GetOAuthClientResponse.dto";
import { GetOAuthClientsResponseDto } from "@/modules/oauth-clients/controllers/oauth-clients/responses/GetOAuthClientsResponse.dto";
import { OAuthClientGuard } from "@/modules/oauth-clients/guards/oauth-client-guard";
import { OAuthClientsService } from "@/modules/oauth-clients/services/oauth-clients/oauth-clients.service";
import { OAuthClientUsersOutputService } from "@/modules/oauth-clients/services/oauth-clients-users-output.service";
import { UsersRepository } from "@/modules/users/users.repository";

@Controller({
  path: "/v2/oauth-clients",
  version: API_VERSIONS_VALUES,
})
@ApiTags("Deprecated: Platform OAuth Clients")
@UseGuards(ApiAuthGuard, MembershipRolesGuard)
@ApiHeader(API_KEY_HEADER)
export class OAuthClientsController {
  private readonly logger = new Logger("OAuthClientController");

  constructor(
    private readonly oAuthClientUsersOutputService: OAuthClientUsersOutputService,
    private readonly oAuthClientsService: OAuthClientsService,
    private readonly userRepository: UsersRepository,
    private readonly membershipsRepository: MembershipsRepository
  ) {}

  // The client secret authenticates as the owner of the organization. Members may see that a client
  // exists, the secret is for admins and owners.
  private async canReadClientSecret(user: ApiAuthGuardUser, organizationId: number): Promise<boolean> {
    if (user.isSystemAdmin) return true;
    const membership = await this.membershipsRepository.findMembershipByOrgId(organizationId, user.id);
    return Boolean(
      membership?.accepted &&
        (membership.role === MembershipRole.ADMIN || membership.role === MembershipRole.OWNER)
    );
  }

  @Post("/")
  @HttpCode(HttpStatus.CREATED)
  @MembershipRoles([MembershipRole.ADMIN, MembershipRole.OWNER])
  @DocsCreatedResponse({
    description: "Create an OAuth client",
    type: CreateOAuthClientResponseDto,
  })
  @ApiOperation({
    summary: "Create an OAuth client",
    description: `<Warning>These endpoints are deprecated and will be removed in the future.</Warning>`,
  })
  async createOAuthClient(
    @GetOrgId() organizationId: number,
    @Body() body: CreateOAuthClientInput
  ): Promise<CreateOAuthClientResponseDto> {
    this.logger.log(`Creating OAuth Client for organisation ${organizationId}`);

    await this.oAuthClientsService.assertPlatformOrganization(organizationId);

    const oAuthClientCredentials = await this.oAuthClientsService.createOAuthClient(organizationId, body);

    return {
      status: SUCCESS_STATUS,
      data: oAuthClientCredentials,
    };
  }

  @Get("/")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Get all OAuth clients",
    description: `<Warning>These endpoints are deprecated and will be removed in the future.</Warning>`,
  })
  @MembershipRoles([MembershipRole.ADMIN, MembershipRole.OWNER, MembershipRole.MEMBER])
  async getOAuthClients(
    @GetOrgId() organizationId: number,
    @GetUser() user: ApiAuthGuardUser
  ): Promise<GetOAuthClientsResponseDto> {
    const clients = await this.oAuthClientsService.getOAuthClients(organizationId);
    const canReadSecret = await this.canReadClientSecret(user, organizationId);
    return { status: SUCCESS_STATUS, data: canReadSecret ? clients : clients.map(withoutClientSecret) };
  }

  @Get("/:clientId")
  @HttpCode(HttpStatus.OK)
  @MembershipRoles([MembershipRole.ADMIN, MembershipRole.OWNER, MembershipRole.MEMBER])
  @UseGuards(OAuthClientGuard)
  @ApiOperation({
    summary: "Get an OAuth client",
    description: `<Warning>These endpoints are deprecated and will be removed in the future.</Warning>`,
  })
  async getOAuthClientById(
    @Param("clientId") clientId: string,
    @GetUser() user: ApiAuthGuardUser
  ): Promise<GetOAuthClientResponseDto> {
    const client = await this.oAuthClientsService.getOAuthClientById(clientId);
    const canReadSecret = await this.canReadClientSecret(user, client.organizationId);
    return { status: SUCCESS_STATUS, data: canReadSecret ? client : withoutClientSecret(client) };
  }

  @Get("/:clientId/managed-users")
  @HttpCode(HttpStatus.OK)
  @MembershipRoles([MembershipRole.ADMIN, MembershipRole.OWNER])
  @UseGuards(OAuthClientGuard)
  // note(Lauris): Excluding this endpoint because we have oauth-clients-users.controller to fetch oAuth users and I am leaving this endpoint
  // just in case someone is using it.
  @ApiExcludeEndpoint()
  async getOAuthClientManagedUsersById(
    @Param("clientId") clientId: string,
    @Query() queryParams: Pagination
  ): Promise<GetManagedUsersOutput> {
    const { offset, limit } = queryParams;
    const existingManagedUsers = await this.userRepository.findManagedUsersByOAuthClientId(
      clientId,
      offset ?? 0,
      limit ?? 50
    );

    return {
      status: SUCCESS_STATUS,
      data: existingManagedUsers.map((user) => this.oAuthClientUsersOutputService.getResponseUser(user)),
    };
  }

  @Patch("/:clientId")
  @HttpCode(HttpStatus.OK)
  @MembershipRoles([MembershipRole.ADMIN, MembershipRole.OWNER])
  @UseGuards(OAuthClientGuard)
  @ApiOperation({
    summary: "Update an OAuth client",
    description: `<Warning>These endpoints are deprecated and will be removed in the future.</Warning>`,
  })
  async updateOAuthClient(
    @Param("clientId") clientId: string,
    @Body() body: UpdateOAuthClientInput
  ): Promise<GetOAuthClientResponseDto> {
    this.logger.log(`Updating OAuth Client ${clientId}`);
    const client = await this.oAuthClientsService.updateOAuthClient(clientId, body);
    return { status: SUCCESS_STATUS, data: client };
  }

  @Delete("/:clientId")
  @HttpCode(HttpStatus.OK)
  @MembershipRoles([MembershipRole.ADMIN, MembershipRole.OWNER])
  @UseGuards(OAuthClientGuard)
  @ApiOperation({
    summary: "Delete an OAuth client",
    description: `<Warning>These endpoints are deprecated and will be removed in the future.</Warning>`,
  })
  async deleteOAuthClient(@Param("clientId") clientId: string): Promise<GetOAuthClientResponseDto> {
    this.logger.log(`Deleting OAuth Client with ID: ${clientId}`);
    const client = await this.oAuthClientsService.deleteOAuthClient(clientId);
    return { status: SUCCESS_STATUS, data: client };
  }
}
