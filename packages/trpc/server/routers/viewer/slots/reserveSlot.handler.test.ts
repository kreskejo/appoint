import { vi, describe, it, expect, afterEach } from "vitest";

// We want to test that the UID cookie set by reserveSlotHandler is configured with the correct
// SameSite and Secure attributes depending on the environment (http vs https).
// reserveSlotHandler relies on WEBAPP_URL being evaluated at import time, so we need to reset modules
// between tests after tweaking process.env to simulate different deployment environments.
//
// The handler also calls into Prisma and the SelectedSlotRepository, so we stub those parts out.

// We alias the module path once we know WEBAPP_URL has been configured.
const dynamicImportHandler = async () => await import("./reserveSlot.handler");

// The repository instance method is used to check for an existing reservation by someone else.
// To keep this unit test isolated from the database layer, we stub this to always resolve falsey.
vi.mock("@calcom/features/selectedSlots/repositories/PrismaSelectedSlotRepository", () => ({
  PrismaSelectedSlotRepository: vi.fn().mockImplementation(function () {
    return {
      findReservedByOthers: vi.fn().mockResolvedValue(null),
    };
  }),
}));

// A tiny helper to build a canned handler context with stubbed Prisma methods.
const buildContext = () => {
  const prismaStub = {
    eventType: {
      // Return a minimal event type that will exercise the happy path.
      findUnique: vi.fn().mockResolvedValue({ users: [{ id: 1 }], seatsPerTimeSlot: null, length: 15 }),
    },
    booking: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    selectedSlots: {
      upsert: vi.fn().mockResolvedValue(null),
    },
  } as unknown as any;

  // Capture header values to assert on.
  let cookieHeaderValue: string | null = null;
  const resStub = {
    setHeader: vi.fn((_name: string, value: string) => {
      cookieHeaderValue = value;
    }),
  };

  const reqStub = {
    cookies: {},
  };

  return { prismaStub, resStub, reqStub, getCookieHeader: () => cookieHeaderValue };
};

describe("reserveSlotHandler cookie settings", () => {
  const originalWebappUrl = process.env.NEXT_PUBLIC_WEBAPP_URL;

  afterEach(() => {
    // Reset the module registry and restore the WEBAPP_URL between tests.
    vi.resetModules();
    if (originalWebappUrl === undefined) {
      delete process.env.NEXT_PUBLIC_WEBAPP_URL;
    } else {
      process.env.NEXT_PUBLIC_WEBAPP_URL = originalWebappUrl;
    }
  });

  it("sets SameSite=None and Secure when WEBAPP_URL is https", async () => {
    process.env.NEXT_PUBLIC_WEBAPP_URL = "https://example.com";
    vi.resetModules();
    const { reserveSlotHandler } = await dynamicImportHandler();
    const { prismaStub, reqStub, resStub, getCookieHeader } = buildContext();
    // One reading of the clock: two readings can straddle a millisecond and give a 15 min + 1 ms slot.
    const slotStart = Date.now();
    await reserveSlotHandler({
      ctx: { prisma: prismaStub, req: reqStub, res: resStub },
      input: {
        slotUtcStartDate: new Date(slotStart).toISOString(),
        slotUtcEndDate: new Date(slotStart + 15 * 60 * 1000).toISOString(),
        eventTypeId: 1,
        bookingUid: undefined,
        _isDryRun: false,
      },
    });
    const cookie = getCookieHeader();
    expect(cookie).toMatch(/SameSite=None/);
    expect(cookie).toMatch(/Secure/);
  });

  it("falls back to SameSite=Lax and no Secure for http WEBAPP_URL", async () => {
    process.env.NEXT_PUBLIC_WEBAPP_URL = "http://localhost:3000";
    vi.resetModules();
    const { reserveSlotHandler } = await dynamicImportHandler();
    const { prismaStub, reqStub, resStub, getCookieHeader } = buildContext();
    // One reading of the clock: two readings can straddle a millisecond and give a 15 min + 1 ms slot.
    const slotStart = Date.now();
    await reserveSlotHandler({
      ctx: { prisma: prismaStub, req: reqStub, res: resStub },
      input: {
        slotUtcStartDate: new Date(slotStart).toISOString(),
        slotUtcEndDate: new Date(slotStart + 15 * 60 * 1000).toISOString(),
        eventTypeId: 1,
        bookingUid: undefined,
        _isDryRun: false,
      },
    });
    const cookie = getCookieHeader();
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).not.toMatch(/Secure/);
  });
});

describe("reserveSlotHandler slot bounds (A-4, DOS-05)", () => {
  afterEach(() => vi.resetModules());

  const reserve = async (slotUtcStartDate: string, slotUtcEndDate: string) => {
    const { reserveSlotHandler } = await dynamicImportHandler();
    const { prismaStub, resStub, reqStub } = buildContext();
    const result = reserveSlotHandler({
      ctx: { prisma: prismaStub, req: reqStub as any, res: resStub as any },
      input: { eventTypeId: 1, slotUtcStartDate, slotUtcEndDate },
    });
    return { result, prismaStub };
  };
  const inOneHour = Date.now() + 60 * 60 * 1000;
  const iso = (ms: number) => new Date(ms).toISOString();

  it("reserves one slot of the event type's length", async () => {
    const { result, prismaStub } = await reserve(iso(inOneHour), iso(inOneHour + 15 * 60 * 1000));
    await expect(result).resolves.toEqual({ uid: expect.any(String) });
    expect(prismaStub.selectedSlots.upsert).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a range of two years", iso(inOneHour), iso(inOneHour + 2 * 365 * 24 * 60 * 60 * 1000)],
    ["a length the event type does not offer", iso(inOneHour), iso(inOneHour + 60 * 60 * 1000)],
    ["an end before the start", iso(inOneHour), iso(inOneHour - 15 * 60 * 1000)],
    ["something that is not a date", "not-a-date", iso(inOneHour)],
    ["a slot in the past", iso(Date.now() - 3 * 60 * 60 * 1000), iso(Date.now() - 3 * 60 * 60 * 1000 + 15 * 60 * 1000)],
  ])("refuses %s and stores nothing", async (_label, start, end) => {
    const { result, prismaStub } = await reserve(start, end);
    await expect(result).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(prismaStub.selectedSlots.upsert).not.toHaveBeenCalled();
  });
});
