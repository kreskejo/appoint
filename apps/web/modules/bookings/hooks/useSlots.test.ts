// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invalidateSchedule: vi.fn(),
  cancelSchedule: vi.fn(),
  reserve: vi.fn(),
  mutationOptions: undefined as
    | undefined
    | {
        onMutate: () => { hadReservationCookie: boolean };
        onSuccess: (data: { uid: string }, input: unknown, context: { hadReservationCookie: boolean }) => void;
      },
}));

vi.mock("@calcom/trpc/react", () => ({
  trpc: {
    useUtils: () => ({ viewer: { slots: { getSchedule: { invalidate: mocks.invalidateSchedule, cancel: mocks.cancelSchedule } } } }),
    viewer: {
      slots: {
        reserveSlot: {
          useMutation: (options: typeof mocks.mutationOptions) => {
            mocks.mutationOptions = options;
            return { mutate: mocks.reserve };
          },
        },
        removeSelectedSlotMark: { useMutation: () => ({ mutate: vi.fn() }) },
        isAvailable: { useQuery: () => ({ data: undefined }) },
      },
    },
  },
}));
vi.mock("@calcom/features/bookings/Booker/BookerStoreProvider", () => ({
  useBookerStoreContext: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      selectedDuration: null,
      selectedTimeslot: "2030-07-05T09:00:00.000Z",
      setSelectedTimeslot: vi.fn(),
      tentativeSelectedTimeslots: [],
      setTentativeSelectedTimeslots: vi.fn(),
    }),
}));
vi.mock("@calcom/lib/hooks/useCompatSearchParams", () => ({
  useCompatSearchParams: () => new URLSearchParams(),
}));
vi.mock("./useIsQuickAvailabilityCheckFeatureEnabled", () => ({
  useIsQuickAvailabilityCheckFeatureEnabled: () => false,
}));

function clearCookie() {
  // biome-ignore lint/suspicious/noDocumentCookie: the code under test reads document.cookie
  document.cookie = "uid=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
}

/** Runs one reservation the way the mutation does: `onMutate` before the request, `onSuccess` after it. */
async function reserveOnce(uid: string, serverSetsCookie = true) {
  const options = mocks.mutationOptions;
  if (!options) throw new Error("the hook did not register the reservation");
  const context = options.onMutate();
  if (serverSetsCookie) {
    // biome-ignore lint/suspicious/noDocumentCookie: stands in for the Set-Cookie of the answer
    document.cookie = `uid=${uid}; path=/`;
  }
  options.onSuccess({ uid }, undefined, context);
  // Lets the cancellation settle, after which the schedule is asked for again.
  await Promise.resolve();
  await Promise.resolve();
}

describe("useSlots", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.mutationOptions = undefined;
    mocks.cancelSchedule.mockResolvedValue(undefined);
    clearCookie();
  });

  async function mount() {
    const { useSlots } = await import("./useSlots");
    return renderHook(() => useSlots({ id: 1, length: 30 }));
  }

  it("reserves the selected slot", async () => {
    await mount();

    expect(mocks.reserve).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeId: 1,
        slotUtcStartDate: "2030-07-05T09:00:00.000Z",
        slotUtcEndDate: "2030-07-05T09:30:00.000Z",
      })
    );
  });

  it("asks for the schedule again after the reservation that gave the browser its cookie", async () => {
    await mount();

    await reserveOnce("first-uid");

    expect(mocks.invalidateSchedule).toHaveBeenCalledTimes(1);
  });

  it("gives up a schedule request that is under way before asking again", async () => {
    await mount();
    const order: string[] = [];
    mocks.cancelSchedule.mockImplementation(async () => {
      order.push("cancel");
    });
    mocks.invalidateSchedule.mockImplementation(() => {
      order.push("ask again");
    });

    await reserveOnce("first-uid");

    expect(order).toEqual(["cancel", "ask again"]);
  });

  it("does not ask again for later reservations", async () => {
    await mount();

    await reserveOnce("first-uid");
    await reserveOnce("first-uid");
    await reserveOnce("first-uid");

    expect(mocks.invalidateSchedule).toHaveBeenCalledTimes(1);
  });

  it("does not ask again when the browser had the cookie already", async () => {
    // biome-ignore lint/suspicious/noDocumentCookie: a visitor who reserved a slot earlier
    document.cookie = "uid=known-uid; path=/";
    await mount();

    await reserveOnce("known-uid");

    expect(mocks.invalidateSchedule).not.toHaveBeenCalled();
  });

  it("asks only once where the browser never keeps the cookie", async () => {
    await mount();

    await reserveOnce("uid-1", false);
    await reserveOnce("uid-2", false);

    expect(mocks.invalidateSchedule).toHaveBeenCalledTimes(1);
  });
});
