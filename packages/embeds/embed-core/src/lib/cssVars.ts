/**
 * Builds the text of the <style> element that carries the `cssVarsPerTheme` of the `ui` instruction.
 * The instruction arrives by postMessage from the embedding page, so every part that ends up in the style
 * sheet is checked against an allow-list. Anything else is dropped: a `}` in a name or value would close
 * the rule and let the sender add rules of its own to the booking page (e.g. attribute selectors that leak
 * what the visitor types).
 */

const ALLOWED_THEMES = ["light", "dark"];

// Custom property names as used by the app (--cal-brand, --radius-md, ...)
const CSS_VAR_NAME_REGEX = /^[A-Za-z0-9_-]{1,128}$/;

// Colors, lengths, font stacks, var()/calc()/rgb()/hsl()/color-mix() and the like. No `{ } ; < > \ @ : !`,
// no line breaks.
const CSS_VAR_VALUE_REGEX = /^[A-Za-z0-9 \t#%.,()+\-*\/'"_]{1,512}$/;

export function isSafeCssVarName(name: unknown): name is string {
  return typeof name === "string" && CSS_VAR_NAME_REGEX.test(name);
}

export function isSafeCssVarValue(value: unknown): value is string | number {
  if (typeof value === "number") {
    return Number.isFinite(value);
  }
  if (typeof value !== "string" || !CSS_VAR_VALUE_REGEX.test(value)) {
    return false;
  }
  // A comment or an unbalanced bracket/quote would swallow the rest of the sheet, url() would make the
  // page request a resource chosen by the sender.
  if (
    value.includes("/*") ||
    value.includes("*/") ||
    /url\s*\(/i.test(value) ||
    /image-set\s*\(/i.test(value)
  ) {
    return false;
  }
  let depth = 0;
  for (const char of value) {
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (depth < 0) return false;
  }
  if (depth !== 0) {
    return false;
  }
  return (value.split('"').length - 1) % 2 === 0 && (value.split("'").length - 1) % 2 === 0;
}

export function buildCssVarsStyleText(cssVarsPerTheme: unknown): string {
  const lines: string[] = [];
  if (!cssVarsPerTheme || typeof cssVarsPerTheme !== "object") {
    return "";
  }
  for (const [themeName, cssVars] of Object.entries(cssVarsPerTheme as Record<string, unknown>)) {
    if (!ALLOWED_THEMES.includes(themeName) || !cssVars || typeof cssVars !== "object") {
      console.warn(`Embed: ignoring cssVarsPerTheme for unsupported theme`);
      continue;
    }
    lines.push(`.${themeName} {`);
    for (const [cssVarName, value] of Object.entries(cssVars as Record<string, unknown>)) {
      if (!isSafeCssVarName(cssVarName) || !isSafeCssVarValue(value)) {
        console.warn(`Embed: ignoring a CSS variable with an unsupported name or value`);
        continue;
      }
      // The styles are applied inline on .light/.dark elements by the codebase(useCalcomTheme). So, to make sure embed styles take precedence, we add !important
      lines.push(`--${cssVarName}: ${value} !important;`);
    }
    lines.push(`}`);
  }
  return lines.join("\n");
}
