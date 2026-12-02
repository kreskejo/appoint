import type { PrismaClient } from "@calcom/prisma";
import { TRPCError } from "@trpc/server";

/**
 * Checks for the ids an event type create/update refers to (team, parent, profile, hosts, users, children,
 * schedules, app credentials). They live in the handlers' own path, not in the tRPC procedure, because
 * API v2 calls the handlers directly.
 */

type GuardPrisma = Pick<PrismaClient, "eventType" | "membership" | "schedule" | "credential">;

const SCHEDULE_ERROR = "The schedule is not owned by you or your team";
const CREDENTIAL_ERROR = "The app credential does not belong to you or the team of this event type";

const isPresent = <T>(value: T | null | undefined): value is T => value !== null && value !== undefined;

/** Accepted members of the team and, for a team inside an organization, of that organization. */
export async function listAssignableUserIds(
  prisma: Pick<PrismaClient, "membership">,
  teamIds: (number | null | undefined)[]
): Promise<Set<number>> {
  const ids = teamIds.filter(isPresent);
  if (ids.length === 0) return new Set();
  const memberships = await prisma.membership.findMany({
    where: { teamId: { in: ids }, accepted: true },
    select: { userId: true },
  });
  return new Set(memberships.map((membership) => membership.userId));
}

/**
 * A schedule may be attached when it belongs to the caller or, for a team event type, to an accepted
 * member of that team (the same rule the handler applies to `restrictionScheduleId`).
 */
export async function assertSchedulesUsable({
  prisma,
  scheduleIds,
  userId,
  getTeamMemberIds,
}: {
  prisma: Pick<PrismaClient, "schedule">;
  scheduleIds: number[];
  userId: number;
  getTeamMemberIds?: () => Promise<Set<number>>;
}) {
  const ids = Array.from(new Set(scheduleIds));
  if (ids.length === 0) return;
  const schedules = await prisma.schedule.findMany({
    where: { id: { in: ids } },
    select: { id: true, userId: true },
  });
  const ownerById = new Map(schedules.map((schedule) => [schedule.id, schedule.userId]));
  for (const id of ids) {
    const ownerId = ownerById.get(id);
    if (ownerId === userId) continue;
    const teamMemberIds = ownerId !== undefined && getTeamMemberIds ? await getTeamMemberIds() : null;
    if (!teamMemberIds || ownerId === undefined || !teamMemberIds.has(ownerId)) {
      throw new TRPCError({ code: "FORBIDDEN", message: SCHEDULE_ERROR });
    }
  }
}

const readAppCredentialIds = (metadata: unknown): Map<string, unknown> => {
  const result = new Map<string, unknown>();
  if (!metadata || typeof metadata !== "object") return result;
  const apps = (metadata as { apps?: unknown }).apps;
  if (!apps || typeof apps !== "object") return result;
  for (const [appKey, appData] of Object.entries(apps as Record<string, unknown>)) {
    if (!appData || typeof appData !== "object") continue;
    const credentialId = (appData as { credentialId?: unknown }).credentialId;
    if (isPresent(credentialId)) result.set(appKey, credentialId);
  }
  return result;
};

/**
 * `metadata.apps.<app>.credentialId` selects the credential (with its key) that is used when the event
 * type is booked, e.g. the payment account. It must be a credential of one of `ownerUserIds` or of one
 * of `teamIds`. An id that is already stored for the same app is not checked again.
 */
export async function assertAppCredentialsUsable({
  prisma,
  metadata,
  storedMetadata,
  ownerUserIds,
  teamIds,
}: {
  prisma: Pick<PrismaClient, "credential">;
  metadata: unknown;
  storedMetadata?: unknown;
  ownerUserIds: (number | null | undefined)[];
  teamIds: (number | null | undefined)[];
}) {
  const requested = readAppCredentialIds(metadata);
  if (requested.size === 0) return;
  const stored = readAppCredentialIds(storedMetadata);

  const toCheck = new Set<number>();
  for (const [appKey, credentialId] of requested) {
    if (typeof credentialId !== "number" || !Number.isInteger(credentialId)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `metadata.apps.${appKey}.credentialId must be a number`,
      });
    }
    if (stored.get(appKey) === credentialId) continue;
    toCheck.add(credentialId);
  }
  if (toCheck.size === 0) return;

  const credentials = await prisma.credential.findMany({
    where: { id: { in: Array.from(toCheck) } },
    select: { id: true, userId: true, teamId: true },
  });
  const credentialById = new Map(credentials.map((credential) => [credential.id, credential]));
  const users = new Set(ownerUserIds.filter(isPresent));
  const teams = new Set(teamIds.filter(isPresent));
  for (const credentialId of toCheck) {
    const credential = credentialById.get(credentialId);
    const allowed =
      !!credential &&
      ((isPresent(credential.userId) && users.has(credential.userId)) ||
        (isPresent(credential.teamId) && teams.has(credential.teamId)));
    if (!allowed) {
      throw new TRPCError({ code: "FORBIDDEN", message: CREDENTIAL_ERROR });
    }
  }
}

type UpdateReferences = {
  id: number;
  teamId?: number | null;
  parentId?: number | null;
  profileId?: number | null;
  scheduleId?: number | null;
  instantMeetingScheduleId?: number | null;
  instantMeetingSchedule?: number | null;
  metadata?: unknown;
  users?: number[];
  hosts?: { userId: number; scheduleId?: number | null }[];
  children?: { owner: { id: number } }[];
};

/**
 * Validates every foreign id of an event type update against the STORED event type and the caller.
 * The caller's right to update the event type itself is checked before (tRPC procedure / API v2 service).
 */
export async function assertUpdateReferencesAllowed({
  prisma,
  userId,
  input,
}: {
  prisma: GuardPrisma;
  userId: number;
  input: UpdateReferences;
}) {
  const stored = await prisma.eventType.findUnique({
    where: { id: input.id },
    select: {
      userId: true,
      teamId: true,
      parentId: true,
      profileId: true,
      scheduleId: true,
      instantMeetingScheduleId: true,
      metadata: true,
      team: { select: { parentId: true } },
      parent: { select: { teamId: true } },
      users: { select: { id: true } },
      hosts: { select: { userId: true, scheduleId: true } },
    },
  });
  if (!stored) {
    throw new TRPCError({ code: "NOT_FOUND" });
  }

  // An update never moves an event type to another team, parent or profile.
  if (isPresent(input.teamId) && input.teamId !== stored.teamId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The team of an event type cannot be changed" });
  }
  if (isPresent(input.parentId) && input.parentId !== stored.parentId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The parent of an event type cannot be changed" });
  }
  if (isPresent(input.profileId) && input.profileId !== stored.profileId) {
    throw new TRPCError({ code: "FORBIDDEN", message: "The profile of an event type cannot be changed" });
  }

  let assignable: Promise<Set<number>> | undefined;
  const getTeamMemberIds = () => {
    assignable ??= listAssignableUserIds(prisma, [stored.teamId, stored.team?.parentId]);
    return assignable;
  };

  if (stored.teamId && input.hosts?.length) {
    const members = await getTeamMemberIds();
    if (!input.hosts.every((host) => members.has(host.userId))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Hosts must be accepted members of the team" });
    }
  }

  if (input.users?.length) {
    const allowed = stored.teamId
      ? await getTeamMemberIds()
      : new Set([userId, ...stored.users.map((user) => user.id)]);
    if (!input.users.every((id) => allowed.has(id))) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Cannot assign event to users outside of team membership",
      });
    }
  }

  if (input.children?.length) {
    const members = stored.teamId ? await getTeamMemberIds() : new Set<number>();
    if (!input.children.every((child) => members.has(child.owner.id))) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Managed event types can only be assigned to accepted members of the team",
      });
    }
  }

  // A schedule that is already attached is not checked again, only a newly named one.
  const storedInstantId = stored.instantMeetingScheduleId;
  const scheduleIds = [
    input.scheduleId === stored.scheduleId ? null : input.scheduleId,
    input.instantMeetingScheduleId === storedInstantId ? null : input.instantMeetingScheduleId,
    input.instantMeetingSchedule === storedInstantId ? null : input.instantMeetingSchedule,
  ].filter((id): id is number => typeof id === "number" && id !== 0);
  await assertSchedulesUsable({
    prisma,
    scheduleIds,
    userId,
    getTeamMemberIds: stored.teamId ? getTeamMemberIds : undefined,
  });

  // The schedule of a host is one of that host's own schedules.
  if (stored.teamId && input.hosts?.length) {
    const storedHostSchedule = new Map(stored.hosts.map((host) => [host.userId, host.scheduleId]));
    const changed = input.hosts.filter(
      (host) => isPresent(host.scheduleId) && storedHostSchedule.get(host.userId) !== host.scheduleId
    );
    if (changed.length > 0) {
      const schedules = await prisma.schedule.findMany({
        where: { id: { in: changed.map((host) => host.scheduleId as number) } },
        select: { id: true, userId: true },
      });
      const ownerById = new Map(schedules.map((schedule) => [schedule.id, schedule.userId]));
      if (!changed.every((host) => ownerById.get(host.scheduleId as number) === host.userId)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "The schedule of a host must belong to that host",
        });
      }
    }
  }

  await assertAppCredentialsUsable({
    prisma,
    metadata: input.metadata,
    storedMetadata: stored.metadata,
    ownerUserIds: [userId, stored.userId],
    teamIds: [stored.teamId, stored.team?.parentId, stored.parent?.teamId],
  });
}
