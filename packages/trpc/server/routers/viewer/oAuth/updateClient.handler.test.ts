import type { PrismaClient } from "@calcom/prisma";
import { OAuthClientStatus } from "@calcom/prisma/enums";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { updateClientHandler } from "./updateClient.handler";

const mocks = vi.hoisted(() => ({
  findByClientId: vi.fn(),
  update: vi.fn(),
  updateStatus: vi.fn(),
}));

vi.mock("@calcom/features/oauth/repositories/OAuthClientRepository", () => ({
  OAuthClientRepository: class {
    findByClientId = mocks.findByClientId;
    update = mocks.update;
    updateStatus = mocks.updateStatus;
  },
}));

const approvedClient = {
  clientId: "client_123",
  userId: 7,
  name: "Harmless Sync Tool",
  purpose: "Sync calendars",
  redirectUri: "https://app.example/cb",
  logo: "https://app.example/logo.png",
  websiteUrl: "https://app.example",
  status: OAuthClientStatus.APPROVED,
  rejectionReason: null,
};

const owner = { user: { id: 7, role: "USER" }, prisma: {} as PrismaClient };

describe("updateClientHandler — re-review of approved clients", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findByClientId.mockResolvedValue(approvedClient);
  });

  it.each([
    ["name", { name: "Appoint Security (official)" }],
    ["logo", { logo: "https://evil.example/official-logo.png" }],
    ["websiteUrl", { websiteUrl: "https://evil.example" }],
    ["purpose", { purpose: "Account verification" }],
    ["redirectUri", { redirectUri: "https://evil.example/cb" }],
  ])("puts an approved client back to PENDING when the owner changes %s", async (_field, change) => {
    await updateClientHandler({ ctx: owner, input: { clientId: "client_123", ...change } });

    expect(mocks.updateStatus).toHaveBeenCalledWith("client_123", OAuthClientStatus.PENDING);
    expect(mocks.update).toHaveBeenCalledWith("client_123", change);
    // The approval is withdrawn before the new values are stored.
    expect(mocks.updateStatus.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.update.mock.invocationCallOrder[0]
    );
  });

  it("keeps the approval when the owner saves unchanged values", async () => {
    await updateClientHandler({
      ctx: owner,
      input: {
        clientId: "client_123",
        name: approvedClient.name,
        purpose: approvedClient.purpose,
        redirectUri: approvedClient.redirectUri,
        logo: approvedClient.logo,
        websiteUrl: approvedClient.websiteUrl,
      },
    });

    expect(mocks.updateStatus).not.toHaveBeenCalled();
  });

  it("does not touch the status of a client that is not approved", async () => {
    mocks.findByClientId.mockResolvedValue({ ...approvedClient, status: OAuthClientStatus.REJECTED });

    await updateClientHandler({ ctx: owner, input: { clientId: "client_123", name: "New name" } });

    expect(mocks.updateStatus).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith("client_123", { name: "New name" });
  });

  it("refuses a status change by the owner", async () => {
    await expect(
      updateClientHandler({
        ctx: owner,
        input: { clientId: "client_123", status: OAuthClientStatus.APPROVED },
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
