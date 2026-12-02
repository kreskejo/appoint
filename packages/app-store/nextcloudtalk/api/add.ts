import type { NextApiRequest } from "next";
import { stringify } from "node:querystring";

import { WEBAPP_URL } from "@calcom/lib/constants";
import { defaultHandler } from "@calcom/lib/server/defaultHandler";
import { defaultResponder } from "@calcom/lib/server/defaultResponder";

import getAppKeysFromSlug from "../../_utils/getAppKeysFromSlug";
import { encodeOAuthState } from "../../_utils/oauth/encodeOAuthState";

async function handler(req: NextApiRequest) {
  const user = req?.session?.user;
  if (!user) {
    return { status: 401, body: { error: "Unauthorized" } };
  }

  const appKeys = await getAppKeysFromSlug("nextcloudtalk");
  const hostUrl = appKeys.nextcloudTalkHost as string;
  const client_id = appKeys.nextcloudTalkClientId as string;
  const state = encodeOAuthState(req);

  const params = {
    response_type: "code",
    client_id,
    // The client secret stays on the server: this URL is opened in the user's browser, and the
    // authorization request does not need it (the callback sends it with the token request).
    redirect_uri: `${WEBAPP_URL}/api/integrations/nextcloudtalk/callback`,
    state,
  };
  const query = stringify(params);
  const url = `${hostUrl}/index.php/apps/oauth2/authorize?${query}`;
  return { url };
}

export default defaultHandler({
  GET: Promise.resolve({ default: defaultResponder(handler) }),
});
