import { describe, expect, it } from "vitest";

import { sanitizeDisplayName } from "./sanitizeDisplayName";

const formerImplementation = (nameAndEmail: string) => {
  const match = nameAndEmail.match(/^(.*?)\s<(.*)>$/);
  if (match) {
    return `${match[1].replace(/[;,"<>():]/g, " ").replace(/\s+/g, " ")} <${match[2]}>`;
  }
  return nameAndEmail;
};

describe("sanitizeDisplayName", () => {
  it.each([
    "Jane Doe <jane@example.com>",
    'Doe, "Jane" (CEO): <jane@example.com>',
    "jane@example.com",
    "<jane@example.com>",
    " <jane@example.com>",
    "Eve <a@b.c>, Bob <real@x.y>",
    "A < B <a@b.c>",
    "no closing <a@b.c",
    "line\nbreak <a@b.c>",
    "name\n<a@b.c>",
    "a <b\n<a@b.c>",
    "a\n<b <a@b.c>",
    "name <a@b.c>\n",
    "tab\t<a@b.c>",
    "",
  ])("gives the same result as the former pattern for %j", (input) => {
    expect(sanitizeDisplayName(input)).toBe(formerImplementation(input));
  });

  // R2B-12: this shape took 5 s at 80 000 characters and 20 s at 160 000 with the pattern.
  it("is linear for a name made of split points and a line break", () => {
    const build = (pairs: number) => `${" <".repeat(pairs)}\nx <a@b.c>`;
    const time = (input: string) => {
      const startedAt = performance.now();
      sanitizeDisplayName(input);
      return performance.now() - startedAt;
    };
    expect(time(build(80_000))).toBeLessThan(500);
    expect(time(build(400_000))).toBeLessThan(1500);
  });
});
