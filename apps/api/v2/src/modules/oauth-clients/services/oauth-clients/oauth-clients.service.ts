import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";

import { CreateOAuthClientInput, UpdateOAuthClientInput } from "@calcom/platform-types";

import { OAuthClientRepository } from "../../oauth-client.repository";
import { OAuthClientsInputService } from "./oauth-clients-input.service";
import { OAuthClientsOutputService } from "./oauth-clients-output.service";

@Injectable()
export class OAuthClientsService {
  constructor(
    private readonly oauthClientRepository: OAuthClientRepository,
    private readonly oauthClientsInputService: OAuthClientsInputService,
    private readonly oauthClientsOutputService: OAuthClientsOutputService
  ) {}

  /**
   * Platform OAuth clients exist for platform organizations. A client on anything else (an ordinary
   * team, a plain organization) would let its creator sign in as that team's owner with the secret.
   */
  async assertPlatformOrganization(organizationId: number) {
    const organization = await this.oauthClientRepository.getOrganizationFlags(organizationId);
    if (!organization?.isOrganization || !organization.isPlatform) {
      throw new ForbiddenException("OAuth clients can only be created for a platform organization.");
    }
  }

  async createOAuthClient(organizationId: number, input: CreateOAuthClientInput) {
    const transformedInput = this.oauthClientsInputService.transformCreateOAuthClientInput(input);

    const { id, secret } = await this.oauthClientRepository.createOAuthClient(
      organizationId,
      transformedInput
    );

    return {
      clientId: id,
      clientSecret: secret,
    };
  }

  async getOAuthClients(organizationId: number) {
    const clients = await this.oauthClientRepository.getOrganizationOAuthClients(organizationId);
    return this.oauthClientsOutputService.transformOAuthClients(clients);
  }

  async getOAuthClientById(clientId: string) {
    const client = await this.oauthClientRepository.getOAuthClient(clientId);
    if (!client) {
      throw new NotFoundException(`OAuth client with ID ${clientId} not found`);
    }
    return this.oauthClientsOutputService.transformOAuthClient(client);
  }

  async updateOAuthClient(clientId: string, input: UpdateOAuthClientInput) {
    const client = await this.oauthClientRepository.updateOAuthClient(clientId, input);
    return this.oauthClientsOutputService.transformOAuthClient(client);
  }

  async deleteOAuthClient(clientId: string) {
    const client = await this.oauthClientRepository.deleteOAuthClient(clientId);
    return this.oauthClientsOutputService.transformOAuthClient(client);
  }
}
