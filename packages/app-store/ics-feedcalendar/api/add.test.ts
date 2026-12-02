import type { NextApiRequest, NextApiResponse } from "next";
import { describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  user: { findFirstOrThrow: vi.fn() },
  credential: { create: vi.fn() },
}));
vi.mock("@calcom/prisma", () => ({ default: prismaMock, prisma: prismaMock }));
const listCalendars = vi.hoisted(() => vi.fn());
vi.mock("../lib", () => ({ BuildCalendarService: () => ({ listCalendars }) }));
vi.mock("@calcom/lib/crypto", () => ({ symmetricEncrypt: () => "encrypted" }));

import { ICS_MAX_FEEDS } from "../lib/CalendarService";
import handler from "./add";

const post = async (body: unknown) => {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  await handler(
    { method: "POST", body, session: { user: { id: 6 } } } as unknown as NextApiRequest,
    res as unknown as NextApiResponse
  );
  return res;
};

describe("ics-feedcalendar/add (DOS-08: number of feeds)", () => {
  it.each([
    [
      "more feeds than one credential may hold",
      { urls: Array.from({ length: ICS_MAX_FEEDS + 1 }, (_, i) => `https://f.example/${i}.ics`) },
    ],
    ["no list", { urls: "https://f.example/a.ics" }],
    ["an empty list", { urls: [] }],
    ["entries that are not strings", { urls: [{ href: "x" }] }],
    ["no body", undefined],
  ])("refuses %s", async (_label, body) => {
    const res = await post(body);
    expect(res.statusCode).toBe(400);
    expect(prismaMock.credential.create).not.toHaveBeenCalled();
    expect(listCalendars).not.toHaveBeenCalled();
  });

  it("still stores an ordinary list of feeds", async () => {
    prismaMock.user.findFirstOrThrow.mockResolvedValue({ id: 6, email: "free@example.com" });
    listCalendars.mockResolvedValue([{}, {}]);
    const res = await post({ urls: ["https://f.example/a.ics", "https://f.example/b.ics"] });
    expect(res.statusCode).toBe(200);
    expect(prismaMock.credential.create).toHaveBeenCalledTimes(1);
  });
});
