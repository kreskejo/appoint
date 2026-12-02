import { getEnv } from "@/env";
import { sha256Hash, isApiKey, stripApiKey } from "@/lib/api-key";
import { Throttle } from "@/lib/endpoint-throttler-decorator";
import { resolveClientAddress, selectApiKeyCounter, selectThrottleTracker } from "@/lib/throttler-tracker";
import { PrismaReadService } from "@/modules/prisma/prisma-read.service";
import { ThrottlerStorageRedisService } from "@nest-lab/throttler-storage-redis";
import { Inject, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { GUARDS_METADATA } from "@nestjs/common/constants";
import { Reflector } from "@nestjs/core";
import {
  ThrottlerGuard,
  ThrottlerException,
  ThrottlerRequest,
  ThrottlerModuleOptions,
} from "@nestjs/throttler";
import { Request, Response } from "express";
import { z } from "zod";

import { X_CAL_CLIENT_ID, X_CAL_SECRET_KEY } from "@calcom/platform-constants";

const rateLimitSchema = z.object({
  name: z.string(),
  limit: z.number(),
  ttl: z.number(),
  blockDuration: z.number(),
});
export type RateLimitType = z.infer<typeof rateLimitSchema>;
const apiKeyLimitsSchema = z.object({
  /** what the requests of this key are counted on, see selectApiKeyCounter */
  counter: z.string(),
  rateLimits: z.array(rateLimitSchema),
});
type ApiKeyLimits = z.infer<typeof apiKeyLimitsSchema>;

const sixtySecondsMs = 60 * 1000;

@Injectable()
export class CustomThrottlerGuard extends ThrottlerGuard {
  protected logger = new Logger("CustomThrottlerGuard");

  private defaultTttl = Number(getEnv("RATE_LIMIT_DEFAULT_TTL_MS", sixtySecondsMs));

  private defaultLimitApiKey = Number(getEnv("RATE_LIMIT_DEFAULT_LIMIT_API_KEY", 120));
  private defaultLimitOAuthClient = Number(getEnv("RATE_LIMIT_DEFAULT_LIMIT_OAUTH_CLIENT", 500));
  private defaultLimitAccessToken = Number(getEnv("RATE_LIMIT_DEFAULT_LIMIT_ACCESS_TOKEN", 500));
  private defaultLimit = Number(getEnv("RATE_LIMIT_DEFAULT_LIMIT", 120));

  private defaultBlockDuration = Number(getEnv("RATE_LIMIT_DEFAULT_BLOCK_DURATION_MS", sixtySecondsMs));

  constructor(
    options: ThrottlerModuleOptions,
    @Inject(ThrottlerStorageRedisService) protected readonly storageService: ThrottlerStorageRedisService,
    reflector: Reflector,
    private readonly dbRead: PrismaReadService
  ) {
    super(options, storageService, reflector);
    this.storageService = storageService;
  }

  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    const { context } = requestProps;
    const throttleOptions = this.reflector.get(Throttle, context.getHandler());
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const tracker = await this.getTracker(request, this.routeChecksCredentials(context));
    if (throttleOptions) {
      // an unknown key keeps its own counter here; the route's guard rejects it right after
      const counter = tracker.startsWith("api_key_")
        ? ((await this.findApiKeyLimits(tracker))?.counter ?? tracker)
        : tracker;
      return this.handleApiEndpointThrottle(counter, throttleOptions, response);
    }

    if (tracker.startsWith("api_key_")) {
      return this.handleApiKeyRequest(tracker, response);
    } else {
      return this.handleNonApiKeyRequest(tracker, response);
    }
  }

  private async handleApiEndpointThrottle(tracker: string, options: RateLimitType, response: Response) {
    const { isBlocked } = await this.incrementRateLimit(`${tracker}_${options.name}`, options, response);
    if (isBlocked) {
      throw new ThrottlerException("CustomThrottlerGuard - Too many requests. Please try again later.");
    }

    return true;
  }

  private async handleApiKeyRequest(tracker: string, response: Response): Promise<boolean> {
    const limits = await this.findApiKeyLimits(tracker);
    if (!limits) {
      throw new UnauthorizedException("CustomThrottlerGuard - Invalid API Key");
    }

    let allLimitsBlocked = true;
    for (const rateLimit of limits.rateLimits) {
      const { isBlocked } = await this.incrementRateLimit(limits.counter, rateLimit, response);
      if (!isBlocked) {
        allLimitsBlocked = false;
      }
    }

    if (allLimitsBlocked) {
      throw new ThrottlerException("CustomThrottlerGuard - Too many requests. Please try again later.");
    }

    return true;
  }

  private async handleNonApiKeyRequest(tracker: string, response: Response): Promise<boolean> {
    const rateLimit = this.getDefaultRateLimit(tracker);
    /*this.logger.verbose(`Tracker "${tracker}" uses default rate limits because it is not tracking api key:
      ${JSON.stringify(rateLimit, null, 2)}
    `);*/

    const { isBlocked } = await this.incrementRateLimit(tracker, rateLimit, response);
    if (isBlocked) {
      throw new ThrottlerException("CustomThrottlerGuard - Too many requests. Please try again later.");
    }

    return true;
  }

  private getDefaultRateLimit(tracker: string) {
    return {
      name: "default",
      limit: this.getDefaultLimit(tracker),
      ttl: this.getDefaultTtl(),
      blockDuration: this.getDefaultBlockDuration(),
    };
  }

  getDefaultLimit(tracker: string) {
    if (tracker.startsWith("api_key_")) {
      return this.defaultLimitApiKey;
    } else if (tracker.startsWith("oauth_client_")) {
      return this.defaultLimitOAuthClient;
    } else if (tracker.startsWith("access_token_")) {
      return this.defaultLimitAccessToken;
    } else {
      return this.defaultLimit;
    }
  }

  getDefaultTtl() {
    return this.defaultTttl;
  }

  getDefaultBlockDuration() {
    return this.defaultBlockDuration;
  }

  /** The limits of an API key and the counter they are counted on; `null` for a key that does not exist. */
  private async findApiKeyLimits(tracker: string): Promise<ApiKeyLimits | null> {
    const cacheKey = `rate_limit_v2:${tracker}`;

    const cached = await this.storageService.redis.get(cacheKey);
    if (cached) {
      return apiKeyLimitsSchema.parse(JSON.parse(cached));
    }

    const apiKey = tracker.replace("api_key_", "");
    const apiKeyRecord = await this.dbRead.prisma.apiKey.findUnique({
      where: { hashedKey: apiKey },
      select: { id: true, userId: true, teamId: true },
    });

    if (!apiKeyRecord) {
      return null;
    }

    const ownRateLimits: RateLimitType[] = await this.dbRead.prisma.rateLimit.findMany({
      where: { apiKeyId: apiKeyRecord.id },
      select: { name: true, limit: true, ttl: true, blockDuration: true },
    });
    const hasOwnRateLimits = ownRateLimits.length > 0;

    const limits: ApiKeyLimits = {
      counter: selectApiKeyCounter({
        tracker,
        userId: apiKeyRecord.userId,
        teamId: apiKeyRecord.teamId,
        hasOwnRateLimits,
      }),
      rateLimits: hasOwnRateLimits ? ownRateLimits : [this.getDefaultRateLimit(tracker)],
    };

    await this.storageService.redis.set(cacheKey, JSON.stringify(limits), "EX", 3600);

    return limits;
  }

  private async incrementRateLimit(tracker: string, rateLimit: RateLimitType, response: Response) {
    const { name, limit, ttl, blockDuration } = rateLimit;

    const key = `${tracker}:${limit}:${ttl}`;

    const { isBlocked, totalHits, timeToExpire, timeToBlockExpire } = await this.storageService.increment(
      key,
      ttl,
      limit,
      blockDuration,
      name
    );

    const nameFirstUpper = name.charAt(0).toUpperCase() + name.slice(1);
    response.setHeader(`X-RateLimit-Limit-${nameFirstUpper}`, limit);
    response.setHeader(
      `X-RateLimit-Remaining-${nameFirstUpper}`,
      timeToBlockExpire ? 0 : Math.max(0, limit - totalHits)
    );
    response.setHeader(`X-RateLimit-Reset-${nameFirstUpper}`, timeToBlockExpire || timeToExpire);

    /*this.logger.verbose(
      `Tracker "${tracker}" rate limit "${name}" incremented. isBlocked ${isBlocked}, totalHits ${totalHits}, timeToExpire ${timeToExpire}, timeToBlockExpire ${timeToBlockExpire}`
    );*/
    /*this.logger.verbose(
      `Tracker "${tracker}" rate limit "${name}" response headers:
        X-RateLimit-Limit-${nameFirstUpper}: ${limit},
        X-RateLimit-Remaining-${nameFirstUpper}: ${timeToBlockExpire ? 0 : Math.max(0, limit - totalHits)},
        X-RateLimit-Reset-${nameFirstUpper}: ${timeToBlockExpire || timeToExpire}`
    );*/

    return { isBlocked };
  }

  /** A route with no guard at all never looks at the credentials a caller sends. */
  private routeChecksCredentials(context: ThrottlerRequest["context"]): boolean {
    const guards = [
      ...(Reflect.getMetadata(GUARDS_METADATA, context.getHandler()) ?? []),
      ...(Reflect.getMetadata(GUARDS_METADATA, context.getClass()) ?? []),
    ];
    return guards.length > 0;
  }

  protected async getTracker(request: Request, routeChecksCredentials = true): Promise<string> {
    const bearer = request.get("Authorization")?.replace("Bearer ", "");
    const apiKeyPrefix = getEnv("API_KEY_PREFIX", "cal_");
    const source = selectThrottleTracker({
      routeChecksCredentials,
      bearer,
      bearerIsApiKey: !!bearer && isApiKey(bearer, apiKeyPrefix),
      oauthClientId: request.get(X_CAL_CLIENT_ID),
      hasOAuthClientSecret: !!request.get(X_CAL_SECRET_KEY),
      clientAddress: resolveClientAddress({
        headers: request?.headers,
        ip: request.ip,
        trustCloudflareHeader: process.env.API_TRUST_CF_CONNECTING_IP === "true",
      }),
    });

    switch (source.kind) {
      case "api_key":
        return `api_key_${sha256Hash(stripApiKey(source.value, apiKeyPrefix))}`;
      case "access_token":
        return `access_token_${sha256Hash(source.value)}`;
      case "oauth_client":
        return `oauth_client_${sha256Hash(source.value)}`;
      case "ip":
        return `ip_${sha256Hash(source.value)}`;
      default:
        this.logger.verbose(`no tracker found: ${request.url}`);
        return "unknown";
    }
  }
}
