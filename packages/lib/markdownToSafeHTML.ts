import { md } from "@calcom/lib/markdownIt";
import sanitizeHtml from "sanitize-html";

if (typeof window !== "undefined") {
  // This file imports markdown parser which is a costly dependency, so we want to make sure it's not imported on the client side.
  // It is still imported at some places on client in non-booker pages, we can gradually remove it from there and then convert it into an error
  console.warn("`markdownToSafeHTML` should not be imported on the client side.");
}

/** Longest text that is rendered as markdown; anything longer is shown as plain, escaped text. */
export const MAX_MARKDOWN_LENGTH = 100_000;

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Deepest tag nesting (counting unclosed tags) that is still passed to the sanitizer. */
export const MAX_HTML_NESTING_DEPTH = 256;

const VOID_TAGS = new Set(["br", "hr", "img", "input", "wbr", "col", "area", "source", "track", "meta", "link"]);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)[^<>]*?(\/?)>/g;

/** One pass over the tags: does the number of currently open tags ever exceed the limit? */
function exceedsNestingDepth(html: string, limit: number) {
  let depth = 0;
  let match: RegExpExecArray | null;
  TAG.lastIndex = 0;
  while ((match = TAG.exec(html)) !== null) {
    if (match[3] === "/" || VOID_TAGS.has(match[2].toLowerCase())) continue;
    if (match[1] === "/") {
      if (depth > 0) depth--;
    } else if (++depth > limit) {
      return true;
    }
  }
  return false;
}

const LIST_ITEM_BEFORE_NESTED_LIST = /<li>([^<]+|<strong>[^<]*<\/strong>)<\/li>\s*<li>\s*<ul([^>]*)>/g;
const END_OF_NESTED_LIST_ITEM = /\s*<\/li>/y;

/**
 * Match: <li>Some text </li><li><ul>...</ul></li>
 * Convert to: <li>Some text <ul>...</ul></li>
 *
 * Done in one forward pass. It used to be a single pattern with two lazy "anything" parts; on input with many
 * list items it re-scanned the rest of the document for every item (quadratic).
 */
function mergeNestedLists(html: string) {
  const closingTag = "</ul>";
  let result = "";
  let copiedUpTo = 0;
  let nextClosingTag = -1;
  let match: RegExpExecArray | null;

  LIST_ITEM_BEFORE_NESTED_LIST.lastIndex = 0;
  while ((match = LIST_ITEM_BEFORE_NESTED_LIST.exec(html)) !== null) {
    const contentStart = match.index + match[0].length;
    // Matches come in ascending order, so the search for the closing tag never goes backwards.
    if (nextClosingTag < contentStart) {
      nextClosingTag = html.indexOf(closingTag, contentStart);
      if (nextClosingTag === -1) break;
    }
    END_OF_NESTED_LIST_ITEM.lastIndex = nextClosingTag + closingTag.length;
    if (!END_OF_NESTED_LIST_ITEM.test(html)) continue;

    result +=
      html.slice(copiedUpTo, match.index) +
      `<li>${match[1]}<ul${match[2]}>${html.slice(contentStart, nextClosingTag)}</ul></li>`;
    copiedUpTo = END_OF_NESTED_LIST_ITEM.lastIndex;
    LIST_ITEM_BEFORE_NESTED_LIST.lastIndex = copiedUpTo;
  }

  return result + html.slice(copiedUpTo);
}

export function markdownToSafeHTML(markdown: string | null) {
  if (!markdown) return "";
  if (markdown.length > MAX_MARKDOWN_LENGTH) return escapeHtml(markdown);

  const html = md.render(markdown);

  // The sanitizer's work grows with the square of the nesting depth (thousands of unclosed "<b>" took
  // seconds). Nothing a person writes nests this deep, so such input is shown as plain text instead.
  if (exceedsNestingDepth(html, MAX_HTML_NESTING_DEPTH)) return escapeHtml(markdown);

  const safeHTML = sanitizeHtml(html);

  const safeHTMLWithListFormatting = safeHTML
    .replace(
      /<ul>/g,
      "<ul style='list-style-type: disc; list-style-position: inside; margin-left: 12px; margin-bottom: 4px'>"
    )
    .replace(
      /<ol>/g,
      "<ol style='list-style-type: decimal; list-style-position: inside; margin-left: 12px; margin-bottom: 4px'>"
    )
    .replace(/<a\s+href=/g, "<a target='_blank' class='text-blue-500 hover:text-blue-600' href=")
    .replace(/<h1[^>]*>/g, "<h1 style='font-size: 25px; font-weight: bold; margin-bottom: 8px'>")
    .replace(/<h2[^>]*>/g, "<h2 style='font-size: 20px; font-weight: bold; margin-bottom: 8px'>");

  return mergeNestedLists(safeHTMLWithListFormatting);
}
