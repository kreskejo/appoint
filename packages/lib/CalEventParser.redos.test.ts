import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";

import { getDescription } from "./CalEventParser";

const t = ((key: string) => key) as unknown as TFunction;

const time = (fn: () => unknown) => {
  const startedAt = performance.now();
  fn();
  return performance.now() - startedAt;
};

describe("getDescription link conversion (R2B-13)", () => {
  it("still converts links to text", () => {
    expect(getDescription(t, '<p>See <a href="https://example.com/a">the page</a></p>')).toContain(
      "the page (https://example.com/a)"
    );
    expect(
      getDescription(t, '<a target="_blank" href="https://example.com">https://example.com</a>')
    ).toContain("https://example.com");
    expect(
      getDescription(t, '<a class="x" data-x="1" href="https://example.com/b" rel="noopener">b</a>')
    ).toContain("b (https://example.com/b)");
  });

  // "<a" + 1 000 blanks took 650 ms, 4 000 blanks 37 s (cubic) with the former pattern.
  it.each([
    ["<a + blanks", (n: number) => `<a${" ".repeat(n)}x`],
    ["<a repeated", (n: number) => "<a ".repeat(n / 3)],
    ['<a href=" repeated', (n: number) => '<a href="'.repeat(n / 9)],
    ["<a x href repeated", (n: number) => "<a x href=".repeat(n / 10)],
  ])("is linear for %s", (_label, build) => {
    expect(time(() => getDescription(t, build(20_000)))).toBeLessThan(500);
    expect(time(() => getDescription(t, build(200_000)))).toBeLessThan(2000);
  });
});
