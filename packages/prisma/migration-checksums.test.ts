import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import recorded from "./migration-checksums.json";

/**
 * Prisma stores the SHA-256 of every applied `migration.sql` in the database. Editing a migration that an
 * instance has already applied, even its comments, makes `prisma migrate dev` report a checksum mismatch.
 * `migration-checksums.json` records those checksums: a change to the schema goes into a new migration,
 * whose checksum is then added to that file.
 */
const migrationsDir = path.join(__dirname, "migrations");

const checksumsOnDisk = Object.fromEntries(
  readdirSync(migrationsDir)
    .filter((name) => existsSync(path.join(migrationsDir, name, "migration.sql")))
    .map((name) => [
      name,
      createHash("sha256").update(readFileSync(path.join(migrationsDir, name, "migration.sql"))).digest("hex"),
    ])
);

describe("prisma migrations", () => {
  it("leaves every recorded migration unchanged", () => {
    const changed = Object.entries(recorded as Record<string, string>)
      .filter(([name, checksum]) => checksumsOnDisk[name] !== checksum)
      .map(([name]) => name);

    expect(changed, "these migrations were edited or removed after they were recorded").toEqual([]);
  });

  it("has a recorded checksum for every migration", () => {
    const unrecorded = Object.keys(checksumsOnDisk).filter((name) => !(name in recorded));

    expect(unrecorded, "add these new migrations to migration-checksums.json").toEqual([]);
  });
});
