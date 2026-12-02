
import { describe, expect, test, vi } from "vitest";

vi.mock("@calcom/app-store/salesforce/lib/graphql/SalesforceGraphQLClient", () => ({
  SalesforceGraphQLClient: vi.fn(),
}));
vi.mock("@calcom/app-store/salesforce/lib/CrmService", () => ({
  default: vi.fn(),
}));
vi.mock("@urql/core", () => ({
  Client: vi.fn(),
  cacheExchange: vi.fn(),
  fetchExchange: vi.fn(),
}));
vi.mock("@urql/exchange-retry", () => ({
  retryExchange: vi.fn(),
}));

import CrmManager from "./crmManager";

// vi.mock("@calcom/app-store/_utils/getCrm");

describe("crmManager tests", () => {
  test("Set crmService if not set", async () => {
    const spy = vi.spyOn(CrmManager.prototype as any, "getCrmService");
    const crmManager = new CrmManager({
      id: 1,
      type: "credential_crm",
      key: {},
      userId: 1,
      teamId: null,
      appId: "crm-app",
      invalid: false,
      user: { email: "test@test.com" },
    });
    expect(crmManager.crmService).toBe(null);

    crmManager.getContacts(["test@test.com"]);

    expect(spy).toHaveBeenCalledTimes(1);
  });
});
