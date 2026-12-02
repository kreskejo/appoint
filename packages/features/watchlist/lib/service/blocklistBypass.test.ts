import { beforeEach, describe, expect, test, vi } from "vitest";

import { WatchlistAction, WatchlistSource, WatchlistType } from "@calcom/prisma/enums";

import type {
  IGlobalWatchlistRepository,
  IOrganizationWatchlistRepository,
} from "../interface/IWatchlistRepositories";
import { GlobalBlockingService } from "./GlobalBlockingService";
import { OrganizationBlockingService } from "./OrganizationBlockingService";
import { SpamCheckService } from "./SpamCheckService";

const entry = (type: WatchlistType, value: string) => ({
  id: value,
  type,
  value,
  description: null,
  action: WatchlistAction.BLOCK,
  isGlobal: true,
  organizationId: null,
  source: WatchlistSource.MANUAL,
  lastUpdatedAt: new Date(),
});

// The entries of the audit PoC, stored exactly as the admin handler stores them
const stored = [
  entry(WatchlistType.DOMAIN, "*.r2bad.example"),
  entry(WatchlistType.EMAIL, "spammer@r2mail.example"),
  entry(WatchlistType.DOMAIN, "r2dom.example"),
];

// Behaves like the repository: `value IN (...)` per type
const find = vi.fn(async ({ emails, domains }: { emails: string[]; domains: string[] }) =>
  stored.filter((e) =>
    e.type === WatchlistType.EMAIL ? emails.includes(e.value) : domains.includes(e.value)
  )
);
const globalRepo = { findBlockingEntriesForEmailsAndDomains: find } as unknown as IGlobalWatchlistRepository;
const orgRepo = {
  findBlockingEntriesForEmailsAndDomains: find,
} as unknown as IOrganizationWatchlistRepository;

describe("blocklist bypasses (R2B-02)", () => {
  const global = new GlobalBlockingService({ globalRepo });
  const org = new OrganizationBlockingService({ orgRepo });
  beforeEach(() => vi.clearAllMocks());

  test.each([
    ["wildcard, one level", "a@x.r2bad.example", true],
    ["wildcard, two levels", "a@x.y.r2bad.example", true],
    ["wildcard, four levels", "a@a.b.c.d.r2bad.example", true],
    ["e-mail exact", "spammer@r2mail.example", true],
    ["e-mail with +tag", "spammer+1@r2mail.example", true],
    ["e-mail with +tag, upper case", "Spammer+Anything@R2MAIL.example", true],
    ["exact domain", "a@r2dom.example", true],
    ["sub-domain of an entry without wildcard (by design not blocked)", "a@sub.r2dom.example", false],
    ["look-alike domain", "a@notr2bad.example", false],
    ["other address of the same mail domain", "other@r2mail.example", false],
    ["clean address", "clean@r2ok.example", false],
  ])("%s: %s", async (_label, email, blocked) => {
    expect((await global.isBlocked(email)).isBlocked).toBe(blocked);
    expect((await org.isBlocked(email, 1)).isBlocked).toBe(blocked);
    expect((await global.areBlocked([email])).get(email.toLowerCase())?.isBlocked).toBe(blocked);
    expect((await org.areBlocked([email], 1)).get(email.toLowerCase())?.isBlocked).toBe(blocked);
  });

  test("blocked addresses are found in a guest list", async () => {
    const spamCheck = new SpamCheckService(global, org);
    const blocked = await spamCheck.getBlockedEmails(
      ["clean@r2ok.example", "Spammer@r2mail.example", "g@x.r2bad.example", "not-an-email"],
      null
    );
    expect([...blocked].sort()).toEqual(["g@x.r2bad.example", "spammer@r2mail.example"]);
  });
});
