import { toPublicUserMetadata, withPublicUserMetadata } from "@/lib/public-user-metadata";

describe("public user metadata", () => {
  const privateMetadata = {
    emailChangeWaitingForVerification: "new@example.net",
    stripeCustomerId: "cus_VICTIM",
    isPremium: true,
    defaultConferencingApp: { appSlug: "x", appLink: "https://meet.example/private" },
    integratorData: "anything",
    defaultBookerLayouts: { enabledLayouts: ["month_view"], defaultLayout: "month_view" },
  };

  it("keeps the booker layout preference and nothing else", () => {
    expect(toPublicUserMetadata(privateMetadata)).toEqual({
      defaultBookerLayouts: privateMetadata.defaultBookerLayouts,
    });
    expect(toPublicUserMetadata({ stripeCustomerId: "cus_VICTIM" })).toEqual({});
    expect(toPublicUserMetadata(null)).toEqual({});
    expect(toPublicUserMetadata("x")).toEqual({});
  });

  it("reduces owner, users and hosts of a public event", () => {
    const event = {
      id: 1,
      owner: { id: 6, metadata: privateMetadata },
      users: [{ id: 6, metadata: privateMetadata }],
      subsetOfUsers: [{ id: 6, metadata: privateMetadata }],
      hosts: [{ userId: 6, user: { id: 6, metadata: privateMetadata } }],
      subsetOfHosts: [{ userId: 6, user: { id: 6, metadata: privateMetadata } }],
      metadata: { apps: {} },
    };
    const result = withPublicUserMetadata(event);
    const text = JSON.stringify(result);
    for (const leaked of ["new@example.net", "cus_VICTIM", "meet.example", "anything", "isPremium"]) {
      expect(text).not.toContain(leaked);
    }
    expect(result.owner.metadata).toEqual({ defaultBookerLayouts: privateMetadata.defaultBookerLayouts });
    expect(result.metadata).toEqual({ apps: {} });
    expect(result.id).toBe(1);
  });

  it("leaves events without users alone", () => {
    expect(withPublicUserMetadata(null)).toBeNull();
    expect(withPublicUserMetadata({ id: 1, owner: null })).toEqual({ id: 1, owner: null });
  });
});
