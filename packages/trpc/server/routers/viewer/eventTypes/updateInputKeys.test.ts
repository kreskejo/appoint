import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";
import path from "node:path";

import { updateEventTypeInputKeys } from "./types";

describe("updateEventTypeInputKeys", () => {
  it("lists ordinary update fields", () => {
    expect(updateEventTypeInputKeys).toEqual(expect.arrayContaining(["id", "title", "length", "hidden"]));
  });

  it("contains no relation of EventType that the update handler does not take out itself", () => {
    // These are destructured and handled explicitly in update.handler.ts; they never reach `...rest`.
    const handledByHandler = ["users", "hosts", "children", "schedule", "instantMeetingSchedule", "hostGroups", "destinationCalendar", "customInputs", "calVideoSettings"];
    const schema = readFileSync(path.resolve(__dirname, "../../../../../prisma/schema.prisma"), "utf8");
    const models = Array.from(schema.matchAll(/^model (\w+) \{/gm)).map((m) => m[1]);
    const eventTypeBlock = schema.slice(schema.indexOf("model EventType {")).split("\n}")[0];
    const relations = eventTypeBlock
      .split("\n")
      .map((line) => line.trim().split(/\s+/))
      .filter(([name, type]) => name && type && models.includes(type.replace(/[?\[\]]/g, "")))
      .map(([name]) => name);
    expect(relations).toContain("owner");
    const passedOn = relations.filter((r) => updateEventTypeInputKeys.includes(r) && !handledByHandler.includes(r));
    expect(passedOn).toEqual([]);
  });

  it("does not list the keys that would allow a nested write", () => {
    for (const key of ["owner", "team", "bookings", "webhooks", "parent", "profile"]) {
      expect(updateEventTypeInputKeys).not.toContain(key);
    }
  });
});
