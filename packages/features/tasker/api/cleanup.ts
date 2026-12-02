import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import tasker from "..";
import { isAuthorizedCronRequest } from "@calcom/lib/cronAuth";

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (!isAuthorizedCronRequest(authHeader, { apiKey: false })) {
    return new Response("Unauthorized", { status: 401 });
  }
  await tasker.cleanup();
  return NextResponse.json({ success: true });
}
