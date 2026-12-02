/**
 * Lexical wraps formatted text twice when it writes HTML: `<b><strong>…</strong></b>`,
 * `<i><em>…</em></i>` and, for bold italic text, `<i><b><strong>…</strong></b></i>`. Earlier versions wrote
 * the inner tag alone. Turned into Markdown the doubled form gives `****bold****`, and the `<i>` would
 * store italics, which `turndownService` leaves out on purpose. The outer tags Lexical adds are dropped
 * here, so what is stored stays what it was.
 */
export function normalizeEditorHtml(html: string): string {
  return html
    .replace(/<i>(?=<(?:em|b|strong)\b)/g, "")
    .replace(/(<\/(?:em|b|strong)>)<\/i>/g, "$1")
    .replace(/<b>(?=<strong\b)/g, "")
    .replace(/(<\/strong>)<\/b>/g, "$1");
}
