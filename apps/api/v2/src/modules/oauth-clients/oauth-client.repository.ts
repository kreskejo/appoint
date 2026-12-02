import { PrismaReadService } from "@/modules/prisma/prisma-read.service";
import { PrismaWriteService } from "@/modules/prisma/prisma-write.service";
import { isUsableSecret } from "@/modules/tokens/tokens.repository";
import { Injectable } from "@nestjs/common";

import type { PlatformOAuthClient, Prisma } from "@calcom/prisma/client";

@Injectable()
export class OAuthClientRepository {
  constructor(private readonly dbRead: PrismaReadService, private readonly dbWrite: PrismaWriteService) {}

  async createOAuthClient(
    organizationId: number,
    data: Omit<Prisma.PlatformOAuthClientCreateInput, "organization">
  ) {
    return this.dbWrite.prisma.platformOAuthClient.create({
      data: {
        ...data,
        organizationId,
      },
    });
  }

  async getOAuthClient(clientId: string): Promise<PlatformOAuthClient | null> {
    return this.dbRead.prisma.platformOAuthClient.findUnique({
      where: { id: clientId },
    });
  }

  async getOAuthClientWithOrganization(clientId: string) {
    return this.dbRead.prisma.platformOAuthClient.findUnique({
      where: { id: clientId },
      include: { organization: { select: { isOrganization: true, isPlatform: true } } },
    });
  }

  async getOrganizationFlags(teamId: number) {
    return this.dbRead.prisma.team.findUnique({
      where: { id: teamId },
      select: { isOrganization: true, isPlatform: true },
    });
  }

  async getOAuthClientWithAuthTokens(tokenId: string, clientId: string, clientSecret: string) {
    // An `undefined` value would drop its condition from the query (see isUsableSecret).
    if (!isUsableSecret(tokenId) || !isUsableSecret(clientId) || !isUsableSecret(clientSecret)) {
      return null;
    }
    return this.dbRead.prisma.platformOAuthClient.findUnique({
      where: {
        id: clientId,
        secret: clientSecret,
        authorizationTokens: {
          some: {
            id: tokenId,
          },
        },
      },
      include: {
        authorizationTokens: {
          where: {
            id: tokenId,
          },
          include: {
            owner: {
              select: {
                id: true,
              },
            },
          },
        },
      },
    });
  }

  async getOAuthClientWithRefreshSecret(clientId: string, clientSecret: string, refreshToken: string) {
    // Without this a request that leaves out the client secret found the client by its id alone.
    if (!isUsableSecret(clientId) || !isUsableSecret(clientSecret) || !isUsableSecret(refreshToken)) {
      return null;
    }
    return this.dbRead.prisma.platformOAuthClient.findFirst({
      where: {
        id: clientId,
        secret: clientSecret,
      },
      include: {
        refreshToken: {
          where: {
            secret: refreshToken,
            expiresAt: { gt: new Date() },
          },
        },
      },
    });
  }

  async getOrganizationOAuthClients(organizationId: number): Promise<PlatformOAuthClient[]> {
    return this.dbRead.prisma.platformOAuthClient.findMany({
      where: {
        organization: {
          id: organizationId,
        },
      },
    });
  }

  async updateOAuthClient(
    clientId: string,
    updateData: Prisma.PlatformOAuthClientUpdateInput
  ): Promise<PlatformOAuthClient> {
    return this.dbWrite.prisma.platformOAuthClient.update({
      where: { id: clientId },
      data: updateData,
    });
  }

  async deleteOAuthClient(clientId: string): Promise<PlatformOAuthClient> {
    return this.dbWrite.prisma.platformOAuthClient.delete({
      where: { id: clientId },
    });
  }

  async getByUserId(userId: number) {
    return this.dbRead.prisma.platformOAuthClient.findFirst({
      where: {
        users: {
          some: {
            id: userId,
          },
        },
      },
    });
  }

  async getByTeamId(teamId: number) {
    return this.dbRead.prisma.platformOAuthClient.findFirst({
      where: {
        teams: {
          some: {
            id: teamId,
          },
        },
      },
    });
  }

  async getByOrgId(organizationId: number) {
    return this.dbRead.prisma.platformOAuthClient.findMany({
      where: {
        organizationId,
      },
      select: { id: true },
    });
  }

  async getByEventTypeHosts(eventTypeId: number) {
    const hostWithUserPlatformClient = await this.dbRead.prisma.host.findFirst({
      select: {
        user: { select: { platformOAuthClients: true } },
      },
      where: {
        eventTypeId: eventTypeId,
        user: {
          isPlatformManaged: true,
        },
      },
    });
    return hostWithUserPlatformClient?.user?.platformOAuthClients?.[0] ?? null;
  }
}
