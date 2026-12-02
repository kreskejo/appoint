/**
 * User.metadata holds private data: a pending new e-mail address, billing ids, the default conferencing
 * link, and whatever a platform integrator stored for a managed user. The booking page needs one key of
 * it, the booker layout preference. Nothing else leaves the API with a public event type.
 */
export function toPublicUserMetadata(metadata: unknown): { defaultBookerLayouts?: unknown } {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return {};
  const defaultBookerLayouts = (metadata as Record<string, unknown>).defaultBookerLayouts;
  return defaultBookerLayouts ? { defaultBookerLayouts } : {};
}

type WithMetadata = { metadata?: unknown } | null | undefined;

function reduceUser<T extends WithMetadata>(user: T): T {
  if (!user || typeof user !== "object" || !("metadata" in user)) return user;
  return { ...user, metadata: toPublicUserMetadata(user.metadata) };
}

function reduceUsers(users: unknown): unknown {
  return Array.isArray(users) ? users.map((user) => reduceUser(user as WithMetadata)) : users;
}

function reduceHosts(hosts: unknown): unknown {
  if (!Array.isArray(hosts)) return hosts;
  return hosts.map((host) =>
    host && typeof host === "object" && "user" in host
      ? { ...host, user: reduceUser((host as { user: WithMetadata }).user) }
      : host
  );
}

/** Applies toPublicUserMetadata to every user a public event carries (owner, users, hosts). */
export function withPublicUserMetadata<T>(event: T): T {
  if (!event || typeof event !== "object") return event;
  const source = event as Record<string, unknown>;
  const result: Record<string, unknown> = { ...source };
  if ("owner" in source) result.owner = reduceUser(source.owner as WithMetadata);
  for (const key of ["users", "subsetOfUsers"]) {
    if (key in source) result[key] = reduceUsers(source[key]);
  }
  for (const key of ["hosts", "subsetOfHosts"]) {
    if (key in source) result[key] = reduceHosts(source[key]);
  }
  return result as T;
}
