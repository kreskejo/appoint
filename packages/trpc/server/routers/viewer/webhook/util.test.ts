import { beforeEach, describe, expect, it, vi } from "vitest";

const { webhookFindUnique, eventTypeFindUnique, membershipFindFirst } = vi.hoisted(() => ({
  webhookFindUnique: vi.fn(),
  eventTypeFindUnique: vi.fn(),
  membershipFindFirst: vi.fn(),
}));

vi.mock("@calcom/prisma", () => ({
  prisma: {
    webhook: { findUnique: webhookFindUnique },
    eventType: { findUnique: eventTypeFindUnique },
    membership: { findFirst: membershipFindFirst },
  },
}));

vi.mock("../../../procedures/authedProcedure", () => ({
  default: { input: () => ({ use: () => ({}) }) },
}));

import { assertWebhookAccess } from "./util";

const USER = { id: 1, role: "USER" };
const ADMIN = { id: 2, role: "ADMIN" };
const TEAM_ID = 50;

const asTeamAdmin = () => membershipFindFirst.mockResolvedValue({ id: 9 });
const asOutsider = () => membershipFindFirst.mockResolvedValue(null);

describe("assertWebhookAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    asOutsider();
  });

  it("rejects a team webhook for a user outside the team", async () => {
    webhookFindUnique.mockResolvedValue({ id: "w", userId: null, eventTypeId: null, teamId: TEAM_ID });

    await expect(assertWebhookAccess(USER, { id: "w" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("allows a team webhook for a team admin and asks for an accepted ADMIN/OWNER membership", async () => {
    webhookFindUnique.mockResolvedValue({ id: "w", userId: null, eventTypeId: null, teamId: TEAM_ID });
    asTeamAdmin();

    await expect(assertWebhookAccess(USER, { id: "w" })).resolves.toBeUndefined();
    expect(membershipFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { teamId: TEAM_ID, userId: USER.id, accepted: true, role: { in: ["ADMIN", "OWNER"] } },
      })
    );
  });

  it("rejects creating a webhook for a team the user does not administer", async () => {
    await expect(assertWebhookAccess(USER, { teamId: TEAM_ID })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("allows creating a webhook for a team the user administers", async () => {
    asTeamAdmin();

    await expect(assertWebhookAccess(USER, { teamId: TEAM_ID })).resolves.toBeUndefined();
  });

  it("rejects an ownerless instance webhook for a regular user and allows it for an admin", async () => {
    webhookFindUnique.mockResolvedValue({ id: "w", userId: null, eventTypeId: null, teamId: null });

    await expect(assertWebhookAccess(USER, { id: "w" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(assertWebhookAccess(ADMIN, { id: "w" })).resolves.toBeUndefined();
  });

  it("lets a team admin manage the webhook of a team event type", async () => {
    webhookFindUnique.mockResolvedValue({ id: "w", userId: null, eventTypeId: 7, teamId: null });
    eventTypeFindUnique.mockResolvedValue({ id: 7, userId: null, teamId: TEAM_ID });
    asTeamAdmin();

    await expect(assertWebhookAccess(USER, { id: "w" })).resolves.toBeUndefined();
  });

  it("rejects the webhook of a team event type for a user outside the team", async () => {
    eventTypeFindUnique.mockResolvedValue({ id: 7, userId: null, teamId: TEAM_ID });

    await expect(assertWebhookAccess(USER, { eventTypeId: 7 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("keeps personal webhooks and event types with their owner", async () => {
    webhookFindUnique.mockResolvedValue({ id: "w", userId: USER.id, eventTypeId: null, teamId: null });
    await expect(assertWebhookAccess(USER, { id: "w" })).resolves.toBeUndefined();

    webhookFindUnique.mockResolvedValue({ id: "w", userId: 99, eventTypeId: null, teamId: null });
    await expect(assertWebhookAccess(USER, { id: "w" })).rejects.toMatchObject({ code: "FORBIDDEN" });

    eventTypeFindUnique.mockResolvedValue({ id: 7, userId: USER.id, teamId: null });
    await expect(assertWebhookAccess(USER, { eventTypeId: 7 })).resolves.toBeUndefined();

    eventTypeFindUnique.mockResolvedValue({ id: 7, userId: 99, teamId: null });
    await expect(assertWebhookAccess(USER, { eventTypeId: 7 })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("answers NOT_FOUND for an unknown webhook", async () => {
    webhookFindUnique.mockResolvedValue(null);

    await expect(assertWebhookAccess(USER, { id: "missing" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
