// Prisma 7 reads its settings from this file and no longer loads `.env` on its own.
import { config as loadEnv } from "dotenv";

// The values live in the `.env` of the repository root. Prisma is started from this folder (the package
// scripts) or from the root (the Docker image), so both places are tried; a missing file is not an error.
// This replaces a symlink `packages/prisma/.env -> ../../.env`, which pointed nowhere in the Docker build
// and stopped turbo there.
loadEnv({ path: [".env", "../../.env"], quiet: true });
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "schema.prisma",
  migrations: {
    path: "migrations",
    seed: "yarn seed-basic",
  },
  datasource: {
    // Migrations need a direct connection; a pooled DATABASE_URL is only the fallback. `prisma generate`
    // runs without a database, for example while the Docker image is built, so no value is not an error.
    url: process.env.DATABASE_DIRECT_URL || process.env.DATABASE_URL || "",
  },
});
