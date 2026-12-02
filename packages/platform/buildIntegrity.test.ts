import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Things that broke a clean install (and with it the Docker image) while every other check stayed green,
 * because the developer machine and the test runs still had the built files of an earlier install.
 */
const repoRoot = path.resolve(__dirname, "../..");

// These four are compiled one after the other at install time (`post-install`), each from a clean state.
const COMPILED_AT_INSTALL = ["constants", "enums", "types", "utils"];
const packageName = (dir: string) => `@calcom/platform-${dir}`;

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...sourceFiles(full));
    else if (/\.tsx?$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry)) found.push(full);
  }
  return found;
}

function importedPlatformPackages(dir: string): Set<string> {
  const imported = new Set<string>();
  for (const file of sourceFiles(path.join(repoRoot, "packages/platform", dir))) {
    for (const match of readFileSync(file, "utf8").matchAll(/from\s+["'](@calcom\/platform-[a-z]+)/g)) {
      if (match[1] !== packageName(dir)) imported.add(match[1]);
    }
  }
  return imported;
}

describe("platform packages compiled at install time", () => {
  const imports = new Map(COMPILED_AT_INSTALL.map((dir) => [packageName(dir), importedPlatformPackages(dir)]));

  it("declare every platform package they import", () => {
    // turbo orders `post-install` by the declared dependencies, so an undeclared import is compiled
    // before the package it needs.
    for (const dir of COMPILED_AT_INSTALL) {
      const manifest = JSON.parse(
        readFileSync(path.join(repoRoot, "packages/platform", dir, "package.json"), "utf8")
      );
      const declared = new Set(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }));
      const undeclared = [...(imports.get(packageName(dir)) ?? [])].filter((name) => !declared.has(name));
      expect(undeclared, `${packageName(dir)} imports packages it does not declare`).toEqual([]);
    }
  });

  it("do not import each other in a circle", () => {
    // In a circle each package needs the other one built first, which a clean install cannot give.
    const cycles: string[] = [];
    const visit = (name: string, trail: string[]) => {
      if (trail.includes(name)) {
        cycles.push([...trail.slice(trail.indexOf(name)), name].join(" -> "));
        return;
      }
      for (const next of imports.get(name) ?? []) visit(next, [...trail, name]);
    };
    for (const name of imports.keys()) visit(name, []);
    expect(cycles).toEqual([]);
  });

  it("run post-install after the packages they depend on", () => {
    const turbo = JSON.parse(readFileSync(path.join(repoRoot, "turbo.json"), "utf8"));
    expect(turbo.tasks["post-install"].dependsOn).toContain("^post-install");
  });
});

describe("symlinks in the repository", () => {
  it("point at files that are in the repository too", () => {
    // A link to a file that is not checked in (the root `.env`, for example) points nowhere in a clean
    // checkout and in the Docker build. turbo stops when it meets one.
    const tracked = execFileSync("git", ["ls-files", "-s"], { cwd: repoRoot, encoding: "utf8" })
      .split("\n")
      .filter((line) => line.startsWith("120000"))
      .map((line) => line.split("\t")[1]);
    const all = new Set(
      execFileSync("git", ["ls-files"], { cwd: repoRoot, encoding: "utf8" }).split("\n").filter(Boolean)
    );
    const dangling = tracked.filter((link) => {
      const target = execFileSync("git", ["cat-file", "-p", `:${link}`], { cwd: repoRoot, encoding: "utf8" });
      const resolved = path.normalize(path.join(path.dirname(link), target));
      const isTrackedFile = all.has(resolved);
      const isTrackedDir = [...all].some((file) => file.startsWith(`${resolved}/`));
      return !isTrackedFile && !isTrackedDir;
    });
    expect(dangling).toEqual([]);
  });

  it("the repository is where this test expects it", () => {
    expect(existsSync(path.join(repoRoot, "turbo.json"))).toBe(true);
  });
});
