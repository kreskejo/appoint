import { ZGetInputSchema } from "@calcom/trpc/server/routers/viewer/bookings/get.schema";
import { describe, expect, it } from "vitest";

import { ColumnFilterType, TEXT_FILTER_OPERAND_MAX_LENGTH, ZTextFilterValue } from "../types";
import { isTextFilterValue } from "../utils";

const textFilter = (operand: string) => ({
  type: ColumnFilterType.TEXT,
  data: { operator: "contains" as const, operand },
});

describe("text filter operand length", () => {
  it("accepts operands up to the limit", () => {
    const filter = textFilter("a".repeat(TEXT_FILTER_OPERAND_MAX_LENGTH));

    expect(ZTextFilterValue.safeParse(filter).success).toBe(true);
    expect(isTextFilterValue(filter)).toBe(true);
  });

  it("rejects operands above the limit", () => {
    const filter = textFilter("a".repeat(TEXT_FILTER_OPERAND_MAX_LENGTH + 1));

    expect(ZTextFilterValue.safeParse(filter).success).toBe(false);
    expect(isTextFilterValue(filter)).toBe(false);
  });

  it.each(["attendeeName", "attendeeEmail"])(
    "makes bookings.get refuse an oversized %s pattern instead of sending it to the database",
    (key) => {
      const input = (operand: string) => ({ limit: 10, filters: { [key]: textFilter(operand) } });

      expect(ZGetInputSchema.safeParse(input("Final Check")).success).toBe(true);
      expect(ZGetInputSchema.safeParse(input(`${"a".repeat(2000)}b`)).success).toBe(false);
    }
  );
});
