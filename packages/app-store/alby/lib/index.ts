import type { Client } from "@getalby/sdk";

// The package does not export its types file. This is the invoice its client returns.
type AlbyInvoice = Awaited<ReturnType<Client["getInvoice"]>>;

export * from "./PaymentService";
export * from "./albyCredentialKeysSchema";

export type { AlbyInvoice };
