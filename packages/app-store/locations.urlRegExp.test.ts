import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { guessEventLocationType, MAX_LOCATION_VALUE_LENGTH_FOR_URL_MATCHING } from "./locations";

const appStoreDir = __dirname;

/** Every `urlRegExp` an app ships; they are run against location strings that come from bookers. */
function collectUrlPatterns() {
  const patterns: { app: string; pattern: string }[] = [];
  const visit = (dir: string, depth: number) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === "node_modules") continue;
      const appDir = path.join(dir, entry.name);
      const configPath = path.join(appDir, "config.json");
      if (existsSync(configPath)) {
        const config = JSON.parse(readFileSync(configPath, "utf8"));
        const pattern = config?.appData?.location?.urlRegExp;
        if (typeof pattern === "string") patterns.push({ app: entry.name, pattern });
      } else if (depth < 1) {
        visit(appDir, depth + 1);
      }
    }
  };
  visit(appStoreDir, 0);
  return patterns;
}

const timeMatch = (pattern: string, input: string) => {
  const regExp = new RegExp(pattern);
  const startedAt = performance.now();
  regExp.test(input);
  return performance.now() - startedAt;
};

// Inputs that make a pattern with nested quantifiers or a look-ahead inside a loop run away.
const hostileInputs = (length: number) => [
  `${"a.".repeat(length / 2)}!`,
  `https://${"a.".repeat(length / 2)}!`,
  `https://${"a-".repeat(length / 2)}.`,
  `https://www.${"a".repeat(length)}!`,
  `https://whereby.com${"/a".repeat(length / 2)} `,
  `${"https://".repeat(length / 8)}!`,
];

describe("app urlRegExp patterns (DOS-04)", () => {
  const patterns = collectUrlPatterns();

  it("finds the patterns", () => {
    expect(patterns.length).toBeGreaterThan(10);
    expect(patterns.some(({ app }) => app === "whereby")).toBe(true);
  });

  it.each(patterns)("$app: matching stays linear on hostile input", ({ pattern }) => {
    // 200 000 characters took minutes with the quadratic Whereby pattern (40 000 took 7 s).
    for (const input of hostileInputs(200_000)) {
      expect(timeMatch(pattern, input)).toBeLessThan(1000);
    }
  });

  it("whereby: still accepts the same URLs as before", () => {
    const whereby = new RegExp(patterns.find(({ app }) => app === "whereby")?.pattern ?? "");
    for (const valid of [
      "https://whereby.com/my-room",
      "whereby.com/room",
      "https://team.whereby.com/room?x=1",
      "http://my-team.eu.whereby.com/a/b",
      "https://whereby.com/a-.b",
    ]) {
      expect(whereby.test(valid)).toBe(true);
    }
    for (const invalid of [
      "https://evil.example/whereby.com",
      "https://bad-.whereby.com/room",
      "https://team.whereby.com/a-.b",
      "https://whereby.com.evil.example/room",
      "https://whereby.com/ro om",
    ]) {
      expect(whereby.test(invalid)).toBe(false);
    }
  });
});

describe("guessEventLocationType input bound (DOS-04)", () => {
  it("does not run the app patterns on an oversized value", () => {
    const oversized = `https://whereby.com/${"a".repeat(MAX_LOCATION_VALUE_LENGTH_FOR_URL_MATCHING)}`;
    expect(guessEventLocationType(oversized)).toBeFalsy();
    expect(guessEventLocationType("https://whereby.com/room")?.type).toBe("integrations:whereby_video");
  });
});
