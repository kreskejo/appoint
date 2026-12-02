import type { NextApiRequest, NextApiResponse } from "next";

import { APP_NAME, CAL_URL, EMBED_LIB_URL, WEBAPP_URL } from "@calcom/lib/constants";

// A booking path of this instance: "user/event", "team/sales/demo?month=2026-01"
const CAL_LINK_REGEX = /^[A-Za-z0-9][A-Za-z0-9/_.~+-]{0,255}(\?[A-Za-z0-9=&_.~%+-]{0,512})?$/;

const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A value as a JavaScript literal that is safe inside an inline <script> block. */
export const toInlineScriptLiteral = (value: string) =>
  JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

/**
 * Turns the `url` parameter into a booking path of this instance, or null. Absolute URLs have to
 * point at this instance; nothing of another origin and nothing but a plain path is accepted.
 */
export function getCalLinkFromUrl(url: unknown): string | null {
  if (typeof url !== "string" || url.length === 0 || url.length > 1024) return null;
  let calLink = url;
  if (/^https?:\/\//i.test(url)) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return null;
    }
    const ownOrigins = [WEBAPP_URL, CAL_URL].flatMap((base) => {
      try {
        return [new URL(base).origin];
      } catch {
        return [];
      }
    });
    if (!ownOrigins.includes(parsedUrl.origin) || parsedUrl.username || parsedUrl.password) return null;
    calLink = parsedUrl.pathname + parsedUrl.search;
  }
  calLink = calLink.replace(/^\//, "");
  if (!CAL_LINK_REGEX.test(calLink) || calLink.includes("..") || calLink.includes("//")) return null;
  return calLink;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "POST") {
    const calLink = getCalLinkFromUrl(req.query.url);
    if (!calLink) {
      return res.status(400).json({ message: "URL must be a booking link of this site" });
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");

    const origin = new URL(WEBAPP_URL).origin;

    // Generate HTML with embedded Cal component
    const htmlResponse = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(APP_NAME)}</title>
          <meta charset="UTF-8" />
          <script src="https://s3.amazonaws.com/intercom-sheets.com/messenger-sheet-library.latest.js"></script>
        </head>

        <body>
          <!-- Cal inline embed code begins -->
          <div style="width: 100%; height: 100%; overflow: auto" id="my-cal-inline"></div>
          <script type="text/javascript">
            (function (C, A, L) {
              let p = function (a, ar) { a.q.push(ar); };
              let d = C.document;
              C.Cal =
                C.Cal ||
                function () {
                  let cal = C.Cal;
                  let ar = arguments;
                  if (!cal.loaded) {
                    cal.ns = {};
                    cal.q = cal.q || [];
                    d.head.appendChild(d.createElement("script")).src = A;
                    cal.loaded = true;
                  }
                  if (ar[0] === L) {
                    const api = function () { p(api, arguments); };
                    const namespace = ar[1];
                    api.q = api.q || [];
                    if (typeof namespace === "string") {
                      cal.ns[namespace] = cal.ns[namespace] || api;
                      p(cal.ns[namespace], ar);
                      p(cal, ["initNamespace", namespace]);
                    } else p(cal, ar);
                    return;
                  }
                  p(cal, ar);
                };
            })(window, ${toInlineScriptLiteral(EMBED_LIB_URL)}, "init");

            Cal("init", { origin: ${toInlineScriptLiteral(origin)} });

            Cal("inline", {
              elementOrSelector: "#my-cal-inline",
              calLink: ${toInlineScriptLiteral(calLink)},
              config: {
                theme: "light",
              },
            });
           
           Cal("on", {
              action: "bookingSuccessful",
              callback: (e) => {
                console.log("bookingSuccessful", e)
                try { 
                  INTERCOM_MESSENGER_SHEET_LIBRARY.submitSheet(e.detail.data)
                } catch(error) {
                  console.log("Error Intercom sheet", error)
                }
              }
            });

          </script>
          <!-- Cal inline embed code ends -->
        </body>
      </html>
    `;

    res.status(200).send(htmlResponse);
  } else {
    res.status(405).end(); // Method Not Allowed
  }
}
