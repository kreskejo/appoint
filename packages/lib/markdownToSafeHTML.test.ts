import { describe, expect, it } from "vitest";

import { markdownToSafeHTML, MAX_MARKDOWN_LENGTH } from "./markdownToSafeHTML";

const time = (fn: () => unknown) => {
  const startedAt = performance.now();
  fn();
  return performance.now() - startedAt;
};

describe("markdownToSafeHTML", () => {
  it("still merges a nested list into the preceding list item", () => {
    const html = markdownToSafeHTML("<ul><li>Item</li><li><ul><li>Nested</li></ul></li></ul>");
    expect(html.replace(/\s+/g, " ")).toMatch(/<li>Item<ul[^>]*><li>Nested<\/li><\/ul><\/li>/);
  });

  it("still merges after a bold list item and leaves ordinary lists alone", () => {
    const html = markdownToSafeHTML("<ul><li><strong>Bold</strong></li><li><ul><li>x</li></ul></li></ul>");
    expect(html.replace(/\s+/g, " ")).toMatch(/<li><strong>Bold<\/strong><ul[^>]*><li>x<\/li><\/ul><\/li>/);
    expect(markdownToSafeHTML("- a\n- b")).toMatch(/<li>a<\/li>\s*<li>b<\/li>/);
  });

  // R2B-11: with the former code 80 000 characters of these took up to 3.4 s and every doubling took four
  // times as long (160 000: 13 s). Linear work stays far below the bound at the largest size the pipeline runs on.
  it.each([["<li><strong>a"], ["<li>a</li><li><ul></ul>x</li>"], ["<li>a</li><li><ul>"], ["<b>"]])(
    "stays fast for many repetitions of %s",
    (unit) => {
      const input = unit.repeat(Math.floor(MAX_MARKDOWN_LENGTH / unit.length));
      expect(time(() => markdownToSafeHTML(input))).toBeLessThan(2500);
    }
  );

  it("shows absurdly deep nesting as plain text and keeps ordinary nesting", () => {
    expect(markdownToSafeHTML("<b>".repeat(1000))).toMatch(/^&lt;b&gt;/);
    const nestedList = `${"<ul><li>".repeat(20)}x${"</li></ul>".repeat(20)}`;
    expect(markdownToSafeHTML(nestedList)).toContain("<li>x</li>");
    expect(markdownToSafeHTML("line<br>".repeat(1000))).toContain("<br />");
  });

  it("does not run the pipeline on text beyond the limit and escapes it instead", () => {
    const input = "<li><strong>a".repeat(MAX_MARKDOWN_LENGTH / 10);
    let html = "";
    expect(time(() => (html = markdownToSafeHTML(input)))).toBeLessThan(300);
    expect(html.startsWith("&lt;li&gt;&lt;strong&gt;a")).toBe(true);
  });
});
