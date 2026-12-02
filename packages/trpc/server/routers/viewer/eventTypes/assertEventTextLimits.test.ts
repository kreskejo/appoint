import { describe, expect, it } from "vitest";

import {
  assertCustomEventNameIsValid,
  assertEventTextLimits,
  MAX_EVENT_DESCRIPTION_LENGTH,
} from "./assertEventTextLimits";
import { createHandler } from "./heavy/create.handler";
import { updateHandler } from "./heavy/update.handler";

const badRequest = expect.objectContaining({ code: "BAD_REQUEST" });

describe("assertEventTextLimits", () => {
  it("accepts ordinary texts and absent ones", () => {
    expect(() => assertEventTextLimits({})).not.toThrow();
    expect(() => assertEventTextLimits({ eventName: null, description: null })).not.toThrow();
    expect(() =>
      assertEventTextLimits({
        eventName: "{Event type title} between {Organiser} and {Scheduler}",
        description: "x".repeat(MAX_EVENT_DESCRIPTION_LENGTH),
      })
    ).not.toThrow();
  });

  it("refuses an oversized event name template and description", () => {
    expect(() => assertEventTextLimits({ eventName: "{".repeat(20000) })).toThrowError(badRequest);
    expect(() => assertEventTextLimits({ description: "<li><strong>a".repeat(4616) })).toThrowError(
      badRequest
    );
  });
});

describe("assertCustomEventNameIsValid", () => {
  const bookingFields = [{ name: "name" }, { name: "company" }];

  it("accepts known variables and booking field names", () => {
    expect(() =>
      assertCustomEventNameIsValid({
        eventName: "{Event type title} with {Scheduler} of {company}",
        storedEventName: null,
        bookingFields,
      })
    ).not.toThrow();
  });

  it("refuses an unknown variable in a name that changes", () => {
    expect(() =>
      assertCustomEventNameIsValid({ eventName: "{nope} meeting", storedEventName: "old", bookingFields })
    ).toThrowError(badRequest);
  });

  it("leaves an unchanged stored name alone", () => {
    expect(() =>
      assertCustomEventNameIsValid({
        eventName: "{removedField} meeting",
        storedEventName: "{removedField} meeting",
        bookingFields,
      })
    ).not.toThrow();
  });
});

/** API v2 calls the handlers directly, so the limits must hold without the tRPC input schema. */
describe("event type handlers called without the input schema", () => {
  const untouchedPrisma = new Proxy(
    {},
    {
      get() {
        throw new Error("the database was reached");
      },
    }
  );
  const ctx = { user: { id: 1 }, prisma: untouchedPrisma } as never;

  it("update refuses oversized texts before it reads or writes anything", async () => {
    await expect(
      updateHandler({ ctx, input: { id: 1, eventName: "{".repeat(20000) } as never })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      updateHandler({
        ctx,
        input: { id: 1, description: "a".repeat(MAX_EVENT_DESCRIPTION_LENGTH + 1) } as never,
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("create refuses an oversized description before it reads or writes anything", async () => {
    await expect(
      createHandler({
        ctx,
        input: {
          title: "t",
          slug: "t",
          length: 30,
          description: "a".repeat(MAX_EVENT_DESCRIPTION_LENGTH + 1),
        } as never,
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
