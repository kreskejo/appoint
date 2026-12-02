import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./_utils/getAppKeysFromSlug", () => ({
  default: async (slug: string) =>
    slug === "nextcloudtalk"
      ? {
          nextcloudTalkHost: "https://nc.example.invalid",
          nextcloudTalkClientId: "nc-client",
          nextcloudTalkClientSecret: "NC-INSTANCE-SECRET-AUDIT",
        }
      : slug === "alby"
        ? { client_id: "alby-client", client_secret: "ALBY-INSTANCE-SECRET-AUDIT" }
        : { client_id: "pipedrive-client", client_secret: "PIPEDRIVE-SECRET" },
}));
vi.mock("./_utils/oauth/encodeOAuthState", () => ({ encodeOAuthState: () => "signed-state" }));
vi.mock("@calcom/lib/server/defaultHandler", () => ({ defaultHandler: (handlers: unknown) => handlers }));
vi.mock("@calcom/lib/server/defaultResponder", () => ({ defaultResponder: (fn: unknown) => fn }));

const session = vi.hoisted(() => ({ value: { user: { id: 9161 } } as { user: { id: number } } | null }));
vi.mock("@calcom/features/auth/lib/getServerSession", () => ({
  getServerSession: async () => session.value,
}));

const prismaMock = vi.hoisted(() => ({ credential: { findFirst: vi.fn(), create: vi.fn() } }));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock }));

const adminTeams = vi.hoisted(() => ({ ids: [] as number[] }));
vi.mock("@calcom/features/users/repositories/UserRepository", () => ({
  UserRepository: class {
    getUserAdminTeams = async () => ({ teams: adminTeams.ids.map((id) => ({ team: { id } })) });
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  adminTeams.ids = [];
  prismaMock.credential.create.mockResolvedValue({ id: 1 });
});

describe("instance OAuth client secrets stay on the server (AS-07)", () => {
  it("Nextcloud Talk: the authorize URL handed to the browser carries no client secret", async () => {
    const mod = (await import("./nextcloudtalk/api/add")) as unknown as {
      default: { GET: Promise<{ default: Function }> };
    };
    const result = await (await mod.default.GET).default({
      session: { user: { id: 9161 } },
    } as unknown as NextApiRequest);
    expect(result.url).toContain("client_id=nc-client");
    expect(result.url).toContain("state=signed-state");
    expect(result.url).not.toContain("NC-INSTANCE-SECRET-AUDIT");
    expect(result.url).not.toContain("client_secret");
  });

  it("Alby: the setup page props carry no client secret", async () => {
    const { getServerSideProps } = await import("./alby/pages/setup/_getServerSideProps");
    prismaMock.credential.findFirst.mockResolvedValue(null);
    const result = await getServerSideProps({ params: { slug: "alby" }, req: {} } as never);
    expect(JSON.stringify(result)).not.toContain("ALBY-INSTANCE-SECRET-AUDIT");
    expect(result).toMatchObject({ props: { clientId: "alby-client" } });
    expect(Object.keys((result as { props: object }).props)).not.toContain("clientSecret");
  });
});

describe("Pipedrive add (AS-08)", () => {
  const add = async (teamId?: string) => {
    const { default: handler } = await import("./pipedrive-crm/api/add");
    const res = {
      statusCode: 200,
      body: undefined as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(body: unknown) {
        this.body = body;
        return this;
      },
    };
    await handler(
      { method: "GET", query: { teamId } } as unknown as NextApiRequest,
      res as unknown as NextApiResponse
    );
    return res;
  };

  it("refuses to install on a team the user does not administer", async () => {
    await expect(add("1")).rejects.toMatchObject({ statusCode: 401 });
    expect(prismaMock.credential.create).not.toHaveBeenCalled();
  });

  it("installs on a team for its admin, and for the user without teamId", async () => {
    adminTeams.ids = [1];
    await add("1");
    expect(prismaMock.credential.create.mock.calls[0][0].data).toMatchObject({ teamId: 1 });

    await add(undefined);
    expect(prismaMock.credential.create.mock.calls[1][0].data).toMatchObject({ userId: 9161 });
  });

  it("refuses a teamId that is not a number", async () => {
    await expect(add("abc")).rejects.toMatchObject({ statusCode: 400 });
  });
});
