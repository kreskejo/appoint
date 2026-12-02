import { WEBAPP_URL, WEBSITE_URL, EMBED_LIB_URL } from "@calcom/lib/constants";

// It ensures that redirection URL safe where it is accepted through a query params or other means where user can change it.
export const getSafeRedirectUrl = (url = "") => {
  if (!url) {
    return null;
  }

  //It is important that this fn is given absolute URL because urls that don't start with HTTP can still deceive browser into redirecting to another domain
  if (url.search(/^https?:\/\//) === -1) {
    throw new Error("Pass an absolute URL");
  }

  const urlParsed = new URL(url);

  // Avoid open redirection security vulnerability
  if (![WEBAPP_URL, WEBSITE_URL].some((u) => new URL(u).origin === urlParsed.origin)) {
    url = `${WEBAPP_URL}/`;
  }

  return url;
};

// There is a twin of this fn at packages/embed/embed-core/src/preview.ts (via src/lib/origin.ts) as that can't import this function. Keep it in sync
// Only the exact origins (scheme, host, port) this instance is configured with are accepted. Comparing the
// last two host labels would also accept `evil.co.uk` for `victim.co.uk` and every other tenant of a shared
// hosting domain, and a blanket localhost allowance would accept any port on the visitor's own machine. A
// local development setup still passes because its WEBAPP_URL is the localhost origin itself.
export function isSafeUrlToLoadResourceFrom(urlString: string) {
  try {
    const url = new URL(urlString);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return false;
    }

    // `https://trusted@evil.example` has the origin of evil.example; refuse credentials outright
    if (url.username || url.password) {
      return false;
    }

    return [WEBAPP_URL, EMBED_LIB_URL].some((allowedUrl) => new URL(allowedUrl).origin === url.origin);
  } catch {
    return false;
  }
}
