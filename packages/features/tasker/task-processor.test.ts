import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRET = "whsec-TASK-PAYLOAD-SECRET";
const payload = JSON.stringify({
  secretKey: SECRET,
  webhook: { secret: SECRET, subscriberUrl: "https://x.example" },
});

const prismaMock = vi.hoisted(() => ({
  task: {
    create: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
}));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock }));
vi.mock("./tasks", () => ({
  default: { sendWebhook: async () => async () => undefined },
  tasksConfig: {},
}));

import { Task } from "./repository";
import { TaskProcessor } from "./task-processor";

describe("tasker logging", () => {
  const logged: string[] = [];
  const capture = (...args: unknown[]) => {
    logged.push(args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "));
  };

  beforeEach(() => {
    logged.length = 0;
    for (const level of ["info", "log", "warn", "error", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation(capture);
    }
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not write the task payload (webhook secret, booking data) to the log when a task is created", async () => {
    prismaMock.task.create.mockResolvedValue({ id: "task-1" });
    await Task.create("sendWebhook", payload, { referenceUid: "ref" });

    expect(prismaMock.task.create.mock.calls[0][0].data.payload).toBe(payload);
    expect(logged.some((line) => line.includes("Creating task"))).toBe(true);
    expect(logged.join("\n")).not.toContain(SECRET);
  });

  it("does not write task rows to the log when the queue is processed", async () => {
    prismaMock.task.findMany.mockResolvedValue([
      { id: "task-1", type: "sendWebhook", payload, attempts: 0, maxAttempts: 3, lastFailedAttemptAt: null },
    ]);
    prismaMock.task.update.mockResolvedValue({});

    await new TaskProcessor().processQueue();

    expect(logged.some((line) => line.includes("Processing task task-1"))).toBe(true);
    expect(logged.join("\n")).not.toContain(SECRET);
  });
});
