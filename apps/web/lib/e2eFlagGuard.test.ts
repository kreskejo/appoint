import { describe, expect, it } from "vitest";

import { checkE2EFlag } from "./e2eFlagGuard";

const base = {
  nodeEnv: "production",
  buildTimeFlag: undefined as string | undefined,
  runTimeFlag: undefined as string | undefined,
  webappUrl: "https://cal.example.com",
  allowInProduction: undefined as string | undefined,
};

describe("checkE2EFlag", () => {
  it("is silent without the flag and outside production mode", () => {
    expect(checkE2EFlag(base).action).toBe("ok");
    expect(checkE2EFlag({ ...base, buildTimeFlag: "" }).action).toBe("ok");
    expect(checkE2EFlag({ ...base, nodeEnv: "development", buildTimeFlag: "1" }).action).toBe("ok");
    expect(checkE2EFlag({ ...base, nodeEnv: "test", runTimeFlag: "1" }).action).toBe("ok");
  });

  it("refuses a production server with a public URL, for a build-time and for a run-time flag", () => {
    const built = checkE2EFlag({ ...base, buildTimeFlag: "1" });
    const run = checkE2EFlag({ ...base, runTimeFlag: "1" });

    expect(built.action).toBe("refuse");
    expect(run.action).toBe("refuse");
    expect(built.action === "refuse" && built.message).toContain("Rebuild");
    expect(run.action === "refuse" && run.message).toContain("Remove NEXT_PUBLIC_IS_E2E");
    expect(checkE2EFlag({ ...base, buildTimeFlag: "1", webappUrl: undefined }).action).toBe("refuse");
    expect(
      checkE2EFlag({ ...base, buildTimeFlag: "1", webappUrl: "https://localhost.evil.com" }).action
    ).toBe("refuse");
  });

  it("only warns for the browser tests: production build on a local URL", () => {
    for (const webappUrl of [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://[::1]:3000",
      "http://app.cal.local:3000",
      "http://acme.localhost:3000",
    ]) {
      expect(checkE2EFlag({ ...base, buildTimeFlag: "1", webappUrl }).action).toBe("warn");
    }
  });

  it("only warns when the operator allows it explicitly", () => {
    expect(checkE2EFlag({ ...base, buildTimeFlag: "1", allowInProduction: "1" }).action).toBe("warn");
    expect(checkE2EFlag({ ...base, buildTimeFlag: "1", allowInProduction: "0" }).action).toBe("refuse");
  });
});
