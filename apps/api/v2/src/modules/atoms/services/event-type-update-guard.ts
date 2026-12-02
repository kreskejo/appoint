import { BadRequestException, ForbiddenException } from "@nestjs/common";

/**
 * Columns that say whom an event type belongs to. They are set when the event type is created and
 * never come from the body of an update.
 */
export const SERVER_OWNED_EVENT_TYPE_FIELDS = [
  "teamId",
  "parentId",
  "profileId",
  "userId",
  "createdAt",
  "updatedAt",
] as const;

type UpdateBody = Record<string, unknown>;

function userIdsOf(value: unknown, field: string, pick: (entry: unknown) => unknown): number[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw new BadRequestException(`'${field}' must be a list.`);
  }
  return value.map((entry) => {
    const id = pick(entry);
    if (typeof id !== "number" || !Number.isInteger(id)) {
      throw new BadRequestException(`'${field}' contains an entry without a valid user id.`);
    }
    return id;
  });
}

/**
 * The atoms update route takes the body of the web app's event type form as plain JSON. Its key names
 * are checked against the form's schema, but that schema also knows the fields that tie an event type to
 * people and teams. This is the rule the web app applies before the same update code runs:
 *
 * - the owning team, parent, profile and user cannot be changed (the fields are dropped);
 * - `users`, `hosts` and `children` may only name people the event type can be assigned to: the caller
 *   for a personal event type, accepted members of its team for a team event type.
 *
 * @param assignableUserIds accepted members of the event type's team (and of the team's organization),
 * or `null` for a personal event type.
 */
export function sanitizeAtomEventTypeUpdate<T extends UpdateBody>(
  body: T,
  ctx: { callerId: number; assignableUserIds: ReadonlySet<number> | null }
): T {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new BadRequestException("The request body must be an object.");
  }

  const sanitized: UpdateBody = { ...body };
  for (const field of SERVER_OWNED_EVENT_TYPE_FIELDS) {
    delete sanitized[field];
  }

  const isAssignable = (userId: number) =>
    ctx.assignableUserIds ? ctx.assignableUserIds.has(userId) : userId === ctx.callerId;

  const named: [string, number[]][] = [
    ["users", userIdsOf(body.users, "users", (entry) => entry)],
    ["hosts", userIdsOf(body.hosts, "hosts", (entry) => (entry as { userId?: unknown } | null)?.userId)],
    [
      "children",
      userIdsOf(
        body.children,
        "children",
        (entry) => (entry as { owner?: { id?: unknown } } | null)?.owner?.id
      ),
    ],
  ];

  for (const [field, userIds] of named) {
    if (field !== "users" && userIds.length > 0 && !ctx.assignableUserIds) {
      throw new ForbiddenException(`'${field}' can only be set on a team event type.`);
    }
    if (!userIds.every(isAssignable)) {
      throw new ForbiddenException(`'${field}' names a user this event type cannot be assigned to.`);
    }
  }

  return sanitized as T;
}
