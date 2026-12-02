import type { NextApiRequest, NextApiResponse } from "next";
import { EMBED_LIB_URL } from "@calcom/lib/constants";
import { describe, expect, it } from "vitest";

import handler, { getCalLinkFromUrl, toInlineScriptLiteral } from "./get";

const call = async (url: unknown, method = "POST") => {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.headers["content-type"] = "application/json";
      this.body = body;
      return this;
    },
    send(body: unknown) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
  };
  await handler({ method, query: { url } } as unknown as NextApiRequest, res as unknown as NextApiResponse);
  return res;
};

const webapp = process.env.NEXT_PUBLIC_WEBAPP_URL as string;

describe("intercom/get (AS-04 / X2 / SSI-05)", () => {
  it.each([
    'x"});alert(document.domain);//',
    'x"});alert(document.domain);//</script><img src=x onerror=alert(1)>',
    '</script><script>fetch("/api/auth/session")</script>',
    "x\u2028alert(1)",
    "pro/30min\\",
    "pro/30min'+alert(1)+'",
    "javascript:alert(1)",
    "https://evil.example/pro/30min",
    "https://app.cal.com/pro/30min",
    `${webapp}.evil.example/pro`,
    "//evil.example/pro",
    "pro/../../api/auth/session",
    ["a", "b"],
  ])("answers 400 and reflects nothing for url=%s", async (url) => {
    const res = await call(url);
    expect(res.statusCode).toBe(400);
    expect(res.headers["content-type"]).toBe("application/json");
    expect(JSON.stringify(res.body)).not.toContain("alert");
  });

  it("renders the embed for a booking link of this instance, with this instance's embed script", async () => {
    for (const url of ["pro/30min", `${webapp}/pro/30min?month=2026-12`, "team/sales/demo"]) {
      const res = await call(url);
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/html");
      const html = String(res.body);
      expect(html).toContain(`calLink: ${JSON.stringify(getCalLinkFromUrl(url))}`);
      expect(html).toContain(`})(window, ${JSON.stringify(EMBED_LIB_URL)}, "init")`);
      expect(html).not.toContain("app.cal.com");
    }
    expect(getCalLinkFromUrl(`${webapp}/pro/30min?month=2026-12`)).toBe("pro/30min?month=2026-12");
  });

  it("writes values into the inline script so that they cannot leave the string or the script block", () => {
    const literal = toInlineScriptLiteral('"</script><!--\u2028&');
    expect(literal).not.toMatch(new RegExp("[<>&\\u2028]"));
    expect(JSON.parse(literal)).toBe('"</script><!--\u2028&');
  });

  it("only answers POST", async () => {
    expect((await call("pro/30min", "GET")).statusCode).toBe(405);
  });
});
