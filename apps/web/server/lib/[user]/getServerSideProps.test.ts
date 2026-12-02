import { BIO_MAX_LENGTH } from "@calcom/lib/bio";
import type { GetServerSidePropsContext } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getServerSideProps } from "./getServerSideProps";

const mocks = vi.hoisted(() => ({
  findUsersByUsername: vi.fn(),
  markdownToSafeHTML: vi.fn((markdown: string | null) => `<p>${markdown ?? ""}</p>`),
  stripMarkdown: vi.fn((markdown: string) => markdown),
}));

vi.mock("@calcom/prisma", () => ({ prisma: {}, default: {} }));
vi.mock("@lib/handleOrgRedirect", () => ({ handleOrgRedirect: vi.fn().mockResolvedValue(null) }));
vi.mock("@calcom/features/users/repositories/UserRepository", () => ({
  UserRepository: class {
    findUsersByUsername = mocks.findUsersByUsername;
    findPlatformMembersByUsernames = vi.fn().mockResolvedValue([]);
  },
}));
vi.mock("@calcom/features/eventtypes/lib/getEventTypesPublic", () => ({
  getEventTypesPublic: vi.fn().mockResolvedValue([]),
}));
vi.mock("@calcom/features/profile/lib/getBranding", () => ({
  getBrandingForUser: () => ({ theme: null, brandColor: null, darkBrandColor: null }),
}));
vi.mock("@calcom/lib/markdownToSafeHTML", () => ({ markdownToSafeHTML: mocks.markdownToSafeHTML }));
vi.mock("@calcom/lib/stripMarkdown", () => ({ stripMarkdown: mocks.stripMarkdown }));

const context = {
  query: { user: "avatk", redirect: "false" },
  res: { setHeader: vi.fn() },
} as unknown as GetServerSidePropsContext;

const userWithBio = (bio: string | null) => ({
  id: 1,
  name: "Avatk",
  username: "avatk",
  bio,
  avatarUrl: null,
  verified: false,
  allowSEOIndexing: true,
  profile: { organization: null },
});

describe("public profile page — bio", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("never hands the markdown converters more than a bio may hold, however long the stored one is", async () => {
    mocks.findUsersByUsername.mockResolvedValue([userWithBio("<li><strong>a".repeat(5000))]);

    const result = await getServerSideProps(context);

    expect(mocks.markdownToSafeHTML).toHaveBeenCalledTimes(1);
    expect(mocks.markdownToSafeHTML.mock.calls[0][0]).toHaveLength(BIO_MAX_LENGTH);
    expect(mocks.stripMarkdown).toHaveBeenCalledTimes(1);
    expect(mocks.stripMarkdown.mock.calls[0][0]).toHaveLength(BIO_MAX_LENGTH);
    expect("props" in result && (await result.props).users[0].bio).toHaveLength(BIO_MAX_LENGTH);
  });

  it("leaves an ordinary bio untouched", async () => {
    mocks.findUsersByUsername.mockResolvedValue([userWithBio("Hello **world**")]);

    const result = await getServerSideProps(context);

    expect(mocks.markdownToSafeHTML).toHaveBeenCalledWith("Hello **world**");
    expect(mocks.stripMarkdown).toHaveBeenCalledWith("Hello **world**");
    expect("props" in result && (await result.props).users[0].bio).toBe("Hello **world**");
  });

  it("copes with a missing bio", async () => {
    mocks.findUsersByUsername.mockResolvedValue([userWithBio(null)]);

    const result = await getServerSideProps(context);

    expect("props" in result && (await result.props).safeBio).toBe("<p></p>");
    expect("props" in result && (await result.props).users[0].bio).toBeNull();
  });
});
