import logger from "@calcom/lib/logger";
import { safeStringify } from "@calcom/lib/safeStringify";

import type { BlockingResult } from "../interface/IBlockingService";
import type { GlobalBlockingService } from "./GlobalBlockingService";
import type { OrganizationBlockingService } from "./OrganizationBlockingService";

/**
 * Spam Check Service - Orchestrates spam checking by coordinating blocking checks
 *
 * Checks both global watchlist entries (via GlobalBlockingService) and organization-specific
 * watchlist entries (via OrganizationBlockingService) when an organizationId is provided.
 */
export class SpamCheckService {
  private spamCheckPromise: Promise<BlockingResult> | null = null;

  constructor(
    private readonly globalBlockingService: GlobalBlockingService,
    private readonly organizationBlockingService: OrganizationBlockingService
  ) {}

  startCheck({ email, organizationId }: { email: string; organizationId: number | null }): void {
    this.spamCheckPromise = this.isBlocked(email, organizationId ?? undefined).catch((error) => {
      logger.error("Error starting spam check", safeStringify(error));
      return { isBlocked: false };
    });
  }

  async waitForCheck(): Promise<BlockingResult> {
    if (!this.spamCheckPromise) {
      throw new Error(
        "waitForCheck() called before startCheck(). You must call startCheck() first to initialize spam checking."
      );
    }
    return await this.spamCheckPromise;
  }

  /**
   * Which of these addresses are blocked (global or organization watchlist). Used for the guests of a
   * booking: a blocked address must not become an attendee through the guest list either.
   * Returns the blocked addresses in lower case. Errors are logged and block nobody, like startCheck.
   */
  async getBlockedEmails(emails: string[], organizationId: number | null): Promise<Set<string>> {
    const blocked = new Set<string>();
    await Promise.all(
      emails.map(async (email) => {
        try {
          const result = await this.isBlocked(email, organizationId ?? undefined);
          if (result.isBlocked) blocked.add(email.trim().toLowerCase());
        } catch (error) {
          logger.error("Error checking guest email", safeStringify(error));
        }
      })
    );
    return blocked;
  }

  /**
   * Checks if an email is blocked by global or organization-specific watchlist rules
   * Runs both checks in parallel for better performance
   */
  private async isBlocked(email: string, organizationId?: number): Promise<BlockingResult> {
    const checks = [this.globalBlockingService.isBlocked(email)];

    if (organizationId) {
      checks.push(this.organizationBlockingService.isBlocked(email, organizationId));
    }

    const [globalResult, orgResult] = await Promise.all(checks);

    // Global blocking takes precedence
    if (globalResult.isBlocked) {
      return globalResult;
    }

    // Check organization blocking if it was performed
    if (orgResult?.isBlocked) {
      return orgResult;
    }

    return { isBlocked: false };
  }
}
