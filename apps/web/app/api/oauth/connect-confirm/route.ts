import { getServerSession } from "@calcom/features/auth/lib/getServerSession";
import { WEBAPP_URL } from "@calcom/lib/constants";
import { buildLegacyRequest } from "@lib/buildLegacyCtx";
import { readOAuthTicketReturnUrl, sealOAuthConfirmation } from "@lib/oauthConnectConfirmation";
import { cookies, headers } from "next/headers";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/**
 * A callback of the API's connect flows (calendar, video, payments) sends the browser here before it
 * saves anything. This route states which user is signed in in this browser and sends it back. The API
 * decides what follows; see `lib/oauthConnectConfirmation.ts`.
 */
export async function GET(req: NextRequest) {
  const ticket = req.nextUrl.searchParams.get("t");
  const returnUrl = readOAuthTicketReturnUrl(ticket);
  if (!ticket || !returnUrl) {
    return NextResponse.json(
      { message: "Invalid or expired connection attempt. Start it again." },
      { status: 400 }
    );
  }

  const session = await getServerSession({ req: buildLegacyRequest(await headers(), await cookies()) });
  if (!session?.user?.id) {
    // After signing in the browser comes back here and goes on with the same ticket.
    const here = new URL("/api/oauth/connect-confirm", WEBAPP_URL);
    here.searchParams.set("t", ticket);
    const login = new URL("/auth/login", WEBAPP_URL);
    login.searchParams.set("callbackUrl", here.href);
    return NextResponse.redirect(login, 302);
  }

  const target = new URL(returnUrl);
  target.searchParams.set("t", ticket);
  target.searchParams.set("confirm", sealOAuthConfirmation(session.user.id, ticket));
  return NextResponse.redirect(target, 302);
}

export const dynamic = "force-dynamic";
