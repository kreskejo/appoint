import type { Client } from "@getalby/sdk";

// The package does not export its types file. This is the invoice its client returns.
type Invoice = Awaited<ReturnType<Client["getInvoice"]>>;
import { Webhook } from "svix";

export default function parseInvoice(
  body: string,
  headers: {
    "svix-id": string;
    "svix-timestamp": string;
    "svix-signature": string;
  },
  webhookEndpointSecret: string
): Invoice | null {
  try {
    const wh = new Webhook(webhookEndpointSecret);
    // svix 2 only checks the signature (and throws when it does not match); it no longer returns the payload.
    wh.verify(body, headers);
    return JSON.parse(body) as Invoice;
  } catch (err) {
    // Looks like alby might sent multiple webhooks for the same invoice but it should only work once
    // TODO: remove the Alby webhook when uninstalling the Alby app
    console.error(err);
  }
  return null;
}
