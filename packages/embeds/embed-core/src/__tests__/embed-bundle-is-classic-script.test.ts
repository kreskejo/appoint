import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = path.resolve(__dirname, "..");

function localImports(file: string): string[] {
  const code = readFileSync(path.join(src, file), "utf8");
  return [...code.matchAll(/^import\s+(?!type\b)[^;]*?from\s+"(\.[^"]+)"/gm)].map((match) => match[1]);
}

describe("embed.js stays a classic script", () => {
  // embed.ts and preview.ts are two entries of one Vite build. A module that both import is emitted as a
  // shared chunk, and embed.js then starts with an `import` statement. Customer pages load embed.js with a
  // plain <script> tag, where that is a syntax error and no embed renders.
  it("preview.ts shares no runtime module with embed.ts", () => {
    const shared = localImports("preview.ts").filter((specifier) =>
      localImports("embed.ts").includes(specifier)
    );
    expect(shared).toEqual([]);
  });
});
