import z from "zod";

// The server sends requests with the API key to this URL and appends the API path to it. A query
// string or fragment would cut that path off, so the URL may consist of origin and path only.
// (This file is also used by the setup form in the browser; the check of where the host points is
// done on the server when the request is made, see PaymentService.)
const isPlainHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return !url.search && !url.hash && !value.includes("?") && !value.includes("#") && !url.username && !url.password;
  } catch {
    return false;
  }
};

export const btcpayCredentialKeysSchema = z.object({
  serverUrl: z.string().url().refine(isPlainHttpUrl, { message: "Enter the server URL without query string" }),
  storeId: z.string(),
  apiKey: z.string(),
  webhookSecret: z.string(),
});
