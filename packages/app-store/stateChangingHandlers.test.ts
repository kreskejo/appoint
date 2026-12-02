import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  credential: { findFirst: vi.fn(), create: vi.fn() },
  booking: { findMany: vi.fn() },
  user: { findFirst: vi.fn(), update: vi.fn() },
  app: { update: vi.fn() },
}));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock }));

const reschedule = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./wipemycalother/lib", () => ({ Reschedule: reschedule }));

const vitalClient = vi.hoisted(() => ({
  User: { create: vi.fn(async () => ({ user_id: "v1" })), resolve: vi.fn() },
  Link: { create: vi.fn(async () => ({ link_token: "t" })) },
}));
vi.mock("./vital/lib/client", () => ({
  initVitalClient: async () => vitalClient,
  vitalEnv: { mode: "sandbox", region: "us" },
}));

const larkMessage = vi.hoisted(() => vi.fn());
vi.mock("./larkcalendar/lib/BotService", () => ({ sendPostMsg: larkMessage }));
vi.mock("./feishucalendar/lib/BotService", () => ({ sendPostMsg: larkMessage }));
vi.mock("./_utils/getAppKeysFromSlug", () => ({
  default: async () => ({ open_verification_token: "lark-verification-token", app_id: "a", app_secret: "s" }),
}));
vi.mock("@calcom/lib/server/defaultHandler", () => ({ defaultHandler: (handlers: unknown) => handlers }));
vi.mock("@calcom/lib/server/defaultResponder", () => ({ defaultResponder: (fn: unknown) => fn }));

const usersOfTeam = vi.hoisted(() => ({ member: "teampro@example.com" }));
vi.mock("@calcom/features/credentials/repositories/CredentialRepository", () => ({
  CredentialRepository: class {
    findByAppIdAndKeyValue = async ({ value }: { value: string }) =>
      value === "https://acme.my.salesforce.com"
        ? { id: 1, teamId: 3, key: { id: "https://login.salesforce.com/id/00D5g000004ABCDEAA/005" } }
        : null;
  },
}));
vi.mock("@calcom/features/users/repositories/UserRepository", () => ({
  UserRepository: class {
    findByEmailAndTeamId = async ({ email }: { email: string }) =>
      email === usersOfTeam.member ? { id: 5 } : null;
  },
}));

const response = () => ({
  statusCode: 200,
  body: undefined as unknown,
  redirectedTo: undefined as string | undefined,
  ended: false,
  status(code: number) {
    this.statusCode = code;
    return this;
  },
  json(body: unknown) {
    this.body = body;
    this.ended = true;
    return this;
  },
  redirect(url: string) {
    this.redirectedTo = url;
    this.ended = true;
    return this;
  },
});
const call = async (handler: Function, req: Record<string, unknown>) => {
  const res = response();
  await handler(req as unknown as NextApiRequest, res as unknown as NextApiResponse);
  return res;
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("wipemycalother/wipe (C2)", () => {
  const range = { initialDate: "2026-12-01T00:00:00.000Z", endDate: "2026-12-01T23:59:59.000Z" };
  const json = { "content-type": "application/json" };
  const session = { user: { id: 9163 } };
  const load = async () => (await import("./wipemycalother/api/wipe")).default;

  beforeEach(() => {
    prismaMock.booking.findMany.mockResolvedValue([{ id: 1, uid: "u1", status: "ACCEPTED" }]);
    prismaMock.credential.findFirst.mockResolvedValue({ id: 1 });
  });

  it("refuses the form post another site can send", async () => {
    const res = await call(await load(), {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: range,
      session,
    });
    expect(res.statusCode).toBe(415);
    expect(reschedule).not.toHaveBeenCalled();
  });

  it("refuses a user who has not installed the app", async () => {
    prismaMock.credential.findFirst.mockResolvedValue(null);
    const res = await call(await load(), { method: "POST", headers: json, body: range, session });
    expect(res.statusCode).toBe(403);
    expect(prismaMock.credential.findFirst.mock.calls[0][0].where).toEqual({
      type: "wipemycal_other",
      userId: 9163,
    });
    expect(reschedule).not.toHaveBeenCalled();
  });

  it("refuses dates that are not dates, and always ends the response", async () => {
    const bad = await call(await load(), {
      method: "POST",
      headers: json,
      body: { initialDate: { gte: "x" }, endDate: "y" },
      session,
    });
    expect(bad.statusCode).toBe(400);
    const get = await call(await load(), { method: "GET", headers: json, session });
    expect(get.statusCode).toBe(405);
    expect(get.ended).toBe(true);
    expect(reschedule).not.toHaveBeenCalled();
  });

  it("works for the JSON request of the app's own dialog", async () => {
    const res = await call(await load(), { method: "POST", headers: json, body: range, session });
    expect(res.statusCode).toBe(200);
    expect(reschedule).toHaveBeenCalledWith("u1", "");
    expect(prismaMock.booking.findMany.mock.calls[0][0].where.userId).toBe(9163);
  });
});

describe("vital handlers do not change state on a plain navigation (C4)", () => {
  it("token: GET creates nothing", async () => {
    const { default: handler } = await import("./vital/api/token");
    const res = await call(handler, { method: "GET", session: { user: { id: 1 } } });
    expect(res.statusCode).toBe(405);
    expect(vitalClient.User.create).not.toHaveBeenCalled();
    expect(prismaMock.credential.create).not.toHaveBeenCalled();

    const post = await call(handler, { method: "POST", session: { user: { id: 1 } } });
    expect(post.statusCode).toBe(200);
    expect(prismaMock.credential.create).toHaveBeenCalledTimes(1);
  });

  it("callback: answers without a session and changes nothing for a user who never started linking", async () => {
    const { default: handler } = await import("./vital/api/callback");
    const anonymous = await call(handler, { method: "GET" });
    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.ended).toBe(true);

    prismaMock.credential.findFirst.mockResolvedValue(null);
    const stranger = await call(handler, { method: "GET", session: { user: { id: 1 } } });
    expect(stranger.redirectedTo).toBeDefined();
    expect(prismaMock.user.update).not.toHaveBeenCalled();

    prismaMock.credential.findFirst.mockResolvedValue({ id: 3 });
    prismaMock.user.findFirst.mockResolvedValue({ id: 1, metadata: {} });
    await call(handler, { method: "GET", session: { user: { id: 1 } } });
    expect(prismaMock.user.update).toHaveBeenCalledTimes(1);
  });
});

describe.each(["larkcalendar", "feishucalendar"])("%s events (AS-09)", (app) => {
  const load = async () => {
    const mod = (await import(`./${app}/api/events.ts`)) as {
      default: { POST: Promise<{ default: Function }> };
    };
    return (await mod.default.POST).default;
  };
  const message = (token?: string) => ({
    header: { event_type: "im.message.receive_v1", tenant_key: "t1", ...(token ? { token } : {}) },
    event: { sender: { sender_id: { open_id: "ou_victim" } } },
  });

  it("does not message anyone for an event without the verification token", async () => {
    for (const body of [
      message(),
      message("wrong"),
      { tenant_key: "t1", event: { type: "p2p_chat_create", user: { open_id: "ou_victim" } } },
      { token: { not: "a string" }, ...message() },
    ]) {
      const res = await call(await load(), { method: "POST", body });
      expect(res.statusCode).toBe(401);
    }
    expect(larkMessage).not.toHaveBeenCalled();
  });

  it("handles both event formats with the token", async () => {
    const v2 = await call(await load(), { method: "POST", body: message("lark-verification-token") });
    expect(v2.statusCode).toBe(200);
    const v1 = await call(await load(), {
      method: "POST",
      body: {
        token: "lark-verification-token",
        tenant_key: "t1",
        event: { type: "p2p_chat_create", user: { open_id: "ou_user" } },
      },
    });
    expect(v1.statusCode).toBe(200);
    expect(larkMessage).toHaveBeenCalledTimes(2);
  });

  it("answers events it has no use for instead of leaving the request open", async () => {
    const res = await call(await load(), {
      method: "POST",
      body: { token: "lark-verification-token", event: { type: "something_else" } },
    });
    expect(res.ended).toBe(true);
    expect(res.statusCode).toBe(200);
  });
});

describe("salesforce/user-sync (AS-11)", () => {
  const sync = async (body: Record<string, unknown>) =>
    call((await import("./salesforce/api/user-sync")).default, { method: "POST", body });
  const base = { instanceUrl: "https://acme.my.salesforce.com", orgId: "00D5g000004ABCDEAA" };

  it("gives the same answer for a member, a stranger, a wrong org and an unknown instance", async () => {
    const answers = await Promise.all([
      sync({ ...base, email: "teampro@example.com" }),
      sync({ ...base, email: "nobody@example.com" }),
      sync({ ...base, orgId: "00Dxxxxxxxxxxxxxxx", email: "teampro@example.com" }),
      sync({ instanceUrl: "https://other.my.salesforce.com", orgId: "x", email: "teampro@example.com" }),
    ]);
    const serialized = answers.map((res) => JSON.stringify([res.statusCode, res.body]));
    expect(new Set(serialized).size).toBe(1);
    expect(answers[0].statusCode).toBe(200);
  });

  it("refuses values that are not strings", async () => {
    const res = await sync({ ...base, instanceUrl: { startsWith: "https://" }, email: "a@b.c" });
    expect(res.statusCode).toBe(400);
  });
});
