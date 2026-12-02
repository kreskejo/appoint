import { HttpError } from "@calcom/lib/http-error";
import { isCrossOriginBrowserRequest } from "@calcom/lib/server/requestOrigin";
import prisma from "@calcom/prisma";

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

/**
 * Third parties sign what they send to these endpoints, and a payment that is under way when an admin switches
 * the app off still has to be settled.
 */
const ENDPOINTS_REACHABLE_WHEN_DISABLED = ["webhook"];

type DispatchedRequest = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
};

/**
 * Refuses requests a browser sends from another site on behalf of the signed-in user (CSRF): every request
 * with a method that changes state, and the `add` endpoints, which install an app on GET as well.
 *
 * OAuth callbacks arrive cross-site by design, as GET with a signed state, and are not touched. Requests
 * without a session are left to the handler: third parties call their endpoints without cookies.
 */
export function assertNoCrossSiteRequestForSession({
  req,
  apiEndpoint,
  hasSession,
}: {
  req: DispatchedRequest;
  apiEndpoint: string | undefined;
  hasSession: boolean;
}): void {
  if (!hasSession) return;

  const changesState = !SAFE_METHODS.includes((req.method ?? "GET").toUpperCase()) || apiEndpoint === "add";
  if (changesState && isCrossOriginBrowserRequest(req.headers)) {
    throw new HttpError({ statusCode: 403, message: "Cross-origin request rejected" });
  }
}

/**
 * An app the instance admin has not enabled (or that is not registered at all) has no reachable API.
 */
export async function assertAppIsEnabled({
  appDirName,
  apiEndpoint,
}: {
  appDirName: string;
  apiEndpoint: string | undefined;
}): Promise<void> {
  if (apiEndpoint && ENDPOINTS_REACHABLE_WHEN_DISABLED.includes(apiEndpoint)) return;

  const app = await prisma.app.findFirst({
    where: { OR: [{ dirName: appDirName }, { slug: appDirName }] },
    select: { enabled: true },
  });

  if (!app?.enabled) {
    throw new HttpError({ statusCode: 404, message: "API route not found" });
  }
}
