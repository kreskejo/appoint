/**
 * Loaded through ts-node, so that `require.resolve` below is available.
 * @jest-config-loader ts-node
 */
import type { Config } from "jest";

const config: Config = {
  preset: "ts-jest",
  moduleFileExtensions: ["ts", "js", "json"],
  rootDir: ".",
  moduleNameMapper: {
    // sanitize-html brings an ESM-only htmlparser2, which jest cannot require. Node itself can, so this
    // only concerns the tests: they use the CommonJS build that is a dev dependency of this package.
    "^htmlparser2$": require.resolve("htmlparser2"),
    // The same for uuid, which next-auth requires. See test/shims/uuid.cjs.
    "^uuid$": "<rootDir>/test/shims/uuid.cjs",
    "@/(.*)": "<rootDir>/src/$1",
    "test/(.*)": "<rootDir>/test/$1",
  },
  testEnvironment: "node",
  testRegex: ".*\\.spec\\.ts$",
  transform: {
    "^.+\\.ts$": "ts-jest",
  },
  setupFiles: ["<rootDir>/test/setEnvVars.ts"],
  testPathIgnorePatterns: ["/dist/", "/node_modules/"],
  transformIgnorePatterns: ["/dist/", "/node_modules/"],
};

export default config;
