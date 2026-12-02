import type { PlatformOAuthClientDto } from "@calcom/platform-types";

/** The client as callers see it who are not admin or owner of its organization. */
export function withoutClientSecret(client: PlatformOAuthClientDto): PlatformOAuthClientDto {
  const { secret: _secret, ...rest } = client;
  return rest;
}
