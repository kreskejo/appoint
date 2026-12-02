/**
 * Loaded through ts-node, so that `require.resolve` below is available.
 * @jest-config-loader ts-node
 */
import type { Config } from "jest";

// Detect if sharding is being used by checking for --shard flag
const isSharding = process.argv.some((arg) => arg.includes("--shard"));

// For Jest e2e, we reduce parallelism when sharding in CI to improve test isolation
// since tests share database state and can interfere with each other
const getMaxWorkers = () => {
  if (process.env.CI && isSharding) {
    // In CI with sharding: reduce workers to improve test isolation
    // Sharding already provides parallelism across shards (4 parallel jobs)
    return 4;
  }
  // Local development or non-sharded: use more workers (similar to Playwright)
  return 8;
};

const maxWorkers = getMaxWorkers();

const config: Config = {
  moduleFileExtensions: ["js", "json", "ts"],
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
  testRegex: ".e2e-spec.ts$",
  transform: {
    "^.+\\.ts$": [
      "ts-jest",
      process.env.CI
        ? {
            isolatedModules: true,
            diagnostics: false,
          }
        : {},
    ],
  },
  setupFiles: ["<rootDir>/test/setEnvVars.ts", "jest-date-mock"],
  setupFilesAfterEnv: ["<rootDir>/test/jest.setup-e2e.ts"],
  reporters: [
    "default",
    "jest-summarizing-reporter",
    [
      "jest-junit",
      {
        outputDirectory: "./test-results",
        outputName: "junit.xml",
      },
    ],
  ],
  // Some suites build the whole application and a set of fixtures before their first test. On a small
  // machine with four suites running at once that takes longer than the five seconds jest allows.
  testTimeout: 30_000,
  workerIdleMemoryLimit: "512MB",
  maxWorkers,
  testPathIgnorePatterns: ["/dist/", "/node_modules/"],
  transformIgnorePatterns: ["/dist/", "/node_modules/"],
};

export default config;
