import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { exceedsArrayItemLimit, MAX_INPUT_ARRAY_ITEMS } from "./inputSize";
import { createCallerFactory, procedure, router } from "./trpc";

describe("exceedsArrayItemLimit", () => {
  it("accepts input without lists and input within the limit", () => {
    expect(exceedsArrayItemLimit(undefined, 3)).toBe(false);
    expect(exceedsArrayItemLimit("text", 3)).toBe(false);
    expect(exceedsArrayItemLimit({ a: 1, b: { c: "x" } }, 3)).toBe(false);
    expect(exceedsArrayItemLimit({ ids: [1, 2, 3] }, 3)).toBe(false);
  });

  it("counts the elements of all lists together, however deep they sit", () => {
    expect(exceedsArrayItemLimit({ ids: [1, 2, 3, 4] }, 3)).toBe(true);
    expect(exceedsArrayItemLimit({ a: [1, 2], b: { c: [3, 4] } }, 3)).toBe(true);
    expect(exceedsArrayItemLimit([[1], [2], [3]], 3)).toBe(true);
  });

  it("counts Set and Map entries, which superjson can deliver", () => {
    expect(exceedsArrayItemLimit({ s: new Set([1, 2, 3, 4]) }, 3)).toBe(true);
    expect(exceedsArrayItemLimit(new Map([["a", [1, 2, 3]]]), 3)).toBe(true);
    expect(exceedsArrayItemLimit(new Map([["a", 1]]), 3)).toBe(false);
  });

  it("ends on input that refers to itself", () => {
    const loop: { self?: unknown; ids: number[] } = { ids: [1] };
    loop.self = loop;

    expect(exceedsArrayItemLimit(loop, 3)).toBe(false);
  });
});

describe("procedure input bound", () => {
  const schema = z.object({ ids: z.array(z.string()) });
  const parse = vi.fn((input: unknown) => schema.parse(input));
  const handler = vi.fn(({ input }: { input: { ids: string[] } }) => input.ids.length);
  const testRouter = router({ take: procedure.input(parse).mutation(handler) });
  const caller = createCallerFactory(testRouter)({} as never);

  it("lets ordinary input through to the schema and the handler", async () => {
    await expect(caller.take({ ids: ["a", "b"] })).resolves.toBe(2);
  });

  it("refuses oversized input before the schema sees it", async () => {
    parse.mockClear();
    handler.mockClear();
    // Every element would fail the schema, which is the case that costs zod memory.
    const ids = new Array(MAX_INPUT_ARRAY_ITEMS + 1).fill(0) as unknown as string[];

    await expect(caller.take({ ids })).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });

    expect(parse).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("accepts input exactly at the limit", async () => {
    const ids = new Array(MAX_INPUT_ARRAY_ITEMS).fill("a");

    await expect(caller.take({ ids })).resolves.toBe(MAX_INPUT_ARRAY_ITEMS);
  });
});
