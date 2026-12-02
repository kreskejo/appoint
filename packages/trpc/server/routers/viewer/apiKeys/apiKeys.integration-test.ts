import { randomUUID } from "node:crypto";
import prisma from "@calcom/prisma";
import type { Team, User } from "@calcom/prisma/client";
import { MembershipRole } from "@calcom/prisma/enums";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TrpcSessionUser } from "../../../types";
import { createHandler } from "./create.handler";
import { deleteHandler } from "./delete.handler";
import { editHandler } from "./edit.handler";
import { findKeyOfTypeHandler } from "./findKeyOfType.handler";
import { listHandler } from "./list.handler";

/**
 * The handlers take the key's id from the caller. These tests run them against the database to show
 * that a key is only ever read, changed or deleted for the user it belongs to.
 */
describe("API keys of a user", () => {
  const run = randomUUID().slice(0, 8);
  let owner: User;
  let stranger: User;
  let team: Team;

  const ctxOf = (user: User) => ({ user: user as unknown as NonNullable<TrpcSessionUser> });
  const keyOf = (userId: number, extra: { appId?: string; teamId?: number } = {}) =>
    prisma.apiKey.create({
      data: { id: randomUUID(), userId, hashedKey: `hash-${randomUUID()}`, note: "untouched", ...extra },
    });

  beforeAll(async () => {
    owner = await prisma.user.create({
      data: { username: `apikeys-owner-${run}`, email: `apikeys-owner-${run}@example.com` },
    });
    stranger = await prisma.user.create({
      data: { username: `apikeys-stranger-${run}`, email: `apikeys-stranger-${run}@example.com` },
    });
    team = await prisma.team.create({ data: { name: `apikeys-${run}`, slug: `apikeys-${run}` } });
    await prisma.membership.createMany({
      data: [
        { userId: owner.id, teamId: team.id, role: MembershipRole.ADMIN, accepted: true },
        { userId: stranger.id, teamId: team.id, role: MembershipRole.MEMBER, accepted: true },
      ],
    });
  });

  afterAll(async () => {
    await prisma.webhook.deleteMany({ where: { userId: { in: [owner.id, stranger.id] } } });
    await prisma.apiKey.deleteMany({ where: { userId: { in: [owner.id, stranger.id] } } });
    await prisma.membership.deleteMany({ where: { teamId: team.id } });
    await prisma.team.delete({ where: { id: team.id } });
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, stranger.id] } } });
  });

  it("creates a key that is stored hashed and returned once with the prefix", async () => {
    const key = await createHandler({ ctx: ctxOf(owner), input: { note: "created", neverExpires: true } });

    expect(key.startsWith(process.env.API_KEY_PREFIX ?? "cal_")).toBe(true);
    const stored = await prisma.apiKey.findFirstOrThrow({ where: { userId: owner.id, note: "created" } });
    expect(stored.expiresAt).toBeNull();
    expect(key).not.toContain(stored.hashedKey);
    expect(stored.hashedKey).not.toContain(key.slice(-16));
  });

  it("lists only the caller's keys", async () => {
    const mine = await keyOf(owner.id);
    const theirs = await keyOf(stranger.id);

    const listed = await listHandler({ ctx: { ...ctxOf(owner), prisma } });

    const ids = listed.map((key) => key.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(theirs.id);
  });

  it("does not change another user's key", async () => {
    const theirs = await keyOf(stranger.id);

    await expect(
      editHandler({ ctx: ctxOf(owner), input: { id: theirs.id, note: "taken over" } })
    ).rejects.toThrow();

    const after = await prisma.apiKey.findUniqueOrThrow({ where: { id: theirs.id } });
    expect(after.note).toBe("untouched");
    expect(after.userId).toBe(stranger.id);
  });

  it("changes the caller's own key", async () => {
    const mine = await keyOf(owner.id);

    const updated = await editHandler({ ctx: ctxOf(owner), input: { id: mine.id, note: "renamed" } });

    expect(updated.id).toBe(mine.id);
    expect(updated.note).toBe("renamed");
  });

  it("does not delete another user's key, and leaves that user's Zapier webhooks alone", async () => {
    const theirs = await keyOf(stranger.id, { appId: "zapier" });
    const hook = await prisma.webhook.create({
      data: {
        id: randomUUID(),
        userId: stranger.id,
        appId: "zapier",
        subscriberUrl: `https://example.com/${run}`,
        eventTriggers: [],
      },
    });

    await expect(deleteHandler({ ctx: ctxOf(owner), input: { id: theirs.id } })).rejects.toThrow();

    expect(await prisma.apiKey.findUnique({ where: { id: theirs.id } })).not.toBeNull();
    expect(await prisma.webhook.findUnique({ where: { id: hook.id } })).not.toBeNull();
  });

  it("deletes the caller's own Zapier key together with the caller's Zapier webhooks only", async () => {
    const mine = await keyOf(owner.id, { appId: "zapier" });
    const ownHook = await prisma.webhook.create({
      data: {
        id: randomUUID(),
        userId: owner.id,
        appId: "zapier",
        subscriberUrl: `https://example.com/own-${run}`,
        eventTriggers: [],
      },
    });
    const otherHook = await prisma.webhook.create({
      data: {
        id: randomUUID(),
        userId: owner.id,
        subscriberUrl: `https://example.com/other-${run}`,
        eventTriggers: [],
      },
    });

    await deleteHandler({ ctx: ctxOf(owner), input: { id: mine.id } });

    expect(await prisma.apiKey.findUnique({ where: { id: mine.id } })).toBeNull();
    expect(await prisma.webhook.findUnique({ where: { id: ownHook.id } })).toBeNull();
    expect(await prisma.webhook.findUnique({ where: { id: otherHook.id } })).not.toBeNull();
  });

  it("lets a team admin create a key for the team and refuses a plain member", async () => {
    await expect(
      createHandler({ ctx: ctxOf(stranger), input: { teamId: team.id, neverExpires: true } })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(await prisma.apiKey.count({ where: { teamId: team.id } })).toBe(0);

    await createHandler({ ctx: ctxOf(owner), input: { teamId: team.id, neverExpires: true } });
    expect(await prisma.apiKey.count({ where: { teamId: team.id, userId: owner.id } })).toBe(1);
  });

  it("finds keys of an app for the caller only, and for a team only as its admin", async () => {
    const mine = await keyOf(owner.id, { appId: "make" });
    await keyOf(stranger.id, { appId: "make" });

    const found = await findKeyOfTypeHandler({ ctx: ctxOf(owner), input: { appId: "make" } });
    expect(found.map((key) => key.id)).toEqual([mine.id]);

    await expect(
      findKeyOfTypeHandler({ ctx: ctxOf(stranger), input: { appId: "make", teamId: team.id } })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
