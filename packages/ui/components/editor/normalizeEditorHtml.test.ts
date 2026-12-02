// @vitest-environment jsdom
import { $generateHtmlFromNodes, $generateNodesFromDOM } from "@lexical/html";
import { AutoLinkNode, LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { $getRoot, $insertNodes, createEditor } from "lexical";
import { describe, expect, it } from "vitest";
import turndown from "@calcom/lib/turndownService";
import ExampleTheme from "./ExampleTheme";
import { normalizeEditorHtml } from "./normalizeEditorHtml";

/** What the editor writes for the given content, taken from Lexical itself and not from a fixture. */
function editorHtmlFor(source: string): string {
  const editor = createEditor({
    theme: ExampleTheme,
    nodes: [HeadingNode, ListNode, ListItemNode, QuoteNode, AutoLinkNode, LinkNode],
    onError: (error) => {
      throw error;
    },
  });
  editor.update(
    () => {
      const dom = new DOMParser().parseFromString(source, "text/html");
      $getRoot().clear().select();
      $insertNodes($generateNodesFromDOM(editor, dom));
    },
    { discrete: true }
  );
  let html = "";
  editor.getEditorState().read(() => {
    html = $generateHtmlFromNodes(editor);
  });
  return html;
}

const toMarkdown = (source: string) => turndown(normalizeEditorHtml(editorHtmlFor(source)));

describe("normalizeEditorHtml", () => {
  it("is needed: Lexical wraps bold text twice", () => {
    expect(editorHtmlFor("<p><strong>bold</strong></p>")).toContain("<b><strong");
    expect(turndown(editorHtmlFor("<p><strong>bold</strong></p>"))).toBe("****bold****");
  });

  it("keeps bold text single in Markdown", () => {
    expect(toMarkdown("<p>Hello <strong>bold</strong> text</p>")).toBe("Hello **bold** text");
  });

  // turndownService leaves italics out on purpose. The update must not start to store them.
  it("stores italic text as before, without a mark", () => {
    expect(toMarkdown("<p>Hello <em>italic</em> text</p>")).toBe("Hello italic text");
    expect(toMarkdown("<p><strong><em>both</em></strong></p>")).toBe("**both**");
  });

  it("leaves links, lists and plain text alone", () => {
    expect(toMarkdown("<p>see <a href='https://example.org'>this</a></p>")).toBe("see [this](https://example.org)");
    expect(toMarkdown("<ul><li>one</li><li>two</li></ul>")).toBe("*   one\n*   two");
    expect(toMarkdown("<p>first</p><p>second</p>")).toBe("first\n\nsecond");
  });

  it("does not touch a bold tag that stands alone", () => {
    expect(normalizeEditorHtml("<b>kept</b> <i>kept</i>")).toBe("<b>kept</b> <i>kept</i>");
  });
});
