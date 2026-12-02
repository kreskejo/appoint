import DOMPurify from "dompurify";
import { marked } from "marked";

/**
 * The text comes from whoever configured the event type and is rendered inside the page that embeds the
 * atom, which belongs to somebody else. DOMPurify's default profile removes script but keeps `<style>`,
 * `style=` and form controls: enough to restyle the embedding page, cover it, read form values with
 * attribute selectors, or post a form to another site. They are removed here, as the server-side
 * sanitiser of the web app does.
 */
export const SANITIZE_OPTIONS = {
  FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select", "option", "link", "meta", "base"],
  FORBID_ATTR: ["style", "action", "formaction", "srcset", "background"],
};

export function markdownToSafeHTML(markdown: string | null) {
  if (!markdown) return "";
  marked.use({ async: false });
  const parsedMd = marked.parse(markdown) as string;
  return DOMPurify.sanitize(parsedMd, SANITIZE_OPTIONS);
}
