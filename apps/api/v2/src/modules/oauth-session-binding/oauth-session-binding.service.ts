import {
  openOAuthConfirmation,
  openOAuthState,
  openOAuthTicket,
  sealOAuthTicket,
} from "@/lib/oauth-state/oauth-state";
import { TokensService } from "@/modules/tokens/tokens.service";
import { ForbiddenException, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";

export type BoundCallback =
  /** Send the browser here; nothing was read or saved yet. */
  | { redirect: string }
  /** What the provider sent to the callback. Use these values, not the ones of the current request. */
  | { query: Record<string, string> };

/**
 * Ties an OAuth callback to the browser that started the flow.
 *
 * The connect flows are started with an access token, and the provider sends the browser back to a
 * callback of this API. The API has no session with that browser, so on its own it cannot tell whether
 * the person who gave consent at the provider is the person who started the flow. Someone could start a
 * flow for their own account, pass the provider's address on, and have the other person's calendar,
 * video account or payment account connected to theirs.
 *
 * The web app does have a session. A callback therefore first sends the browser to the web app with a
 * sealed ticket. The web app adds a sealed confirmation naming the signed-in user and sends the browser
 * back. Only when that user owns the access token the flow was started with does the callback go on.
 *
 * Installations whose users never sign in to the web app (managed users of a platform client) cannot
 * pass this check and can switch it off with API_OAUTH_SKIP_SESSION_BINDING=1. The gap described above
 * is then open again for them.
 */
@Injectable()
export class OAuthSessionBindingService {
  constructor(
    private readonly config: ConfigService,
    private readonly tokensService: TokensService
  ) {}

  private isOff(): boolean {
    const value = (process.env.API_OAUTH_SKIP_SESSION_BINDING ?? "").toLowerCase();
    return value === "1" || value === "true";
  }

  async bind(req: Request): Promise<BoundCallback> {
    const query = stringsOf(req.query);
    if (this.isOff()) return { query };

    if (query.t !== undefined || query.confirm !== undefined) {
      const ticket = openOAuthTicket(query.t);
      const signedInUserId = openOAuthConfirmation(query.confirm, query.t);
      if (ticket.r !== this.callbackUrl(req)) {
        throw new ForbiddenException("This sign-in confirmation belongs to another connection.");
      }
      const accessToken = accessTokenOf(openOAuthState(ticket.q.state));
      const ownerId = accessToken ? await this.tokensService.getAccessTokenOwnerId(accessToken) : null;
      if (!ownerId || ownerId !== signedInUserId) {
        throw new ForbiddenException(
          "This connection was started by another account than the one signed in here. Nothing was connected."
        );
      }
      return { query: ticket.q };
    }

    // Refuses anything this server did not issue before a ticket is made for it.
    openOAuthState(query.state);
    const confirmUrl = new URL("/api/oauth/connect-confirm", this.config.get<string>("app.baseUrl"));
    confirmUrl.searchParams.set("t", sealOAuthTicket({ r: this.callbackUrl(req), q: query }));
    return { redirect: confirmUrl.href };
  }

  /** The public address of the callback that is being handled, without its query. */
  private callbackUrl(req: Request): string {
    const path = req.path;
    const versionAt = path.indexOf("/v2/");
    return `${this.config.get<string>("api.url")}${versionAt === -1 ? path : path.slice(versionAt + 3)}`;
  }
}

function stringsOf(query: Request["query"]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(query)) {
    if (typeof value === "string") result[name] = value;
  }
  return result;
}

/** The connect flows write their state as JSON or, in the oldest one, as URL parameters. */
function accessTokenOf(plainState: string): string | null {
  try {
    const parsed = JSON.parse(plainState) as { accessToken?: unknown };
    return typeof parsed.accessToken === "string" ? parsed.accessToken : null;
  } catch {
    return new URLSearchParams(plainState).get("accessToken");
  }
}
