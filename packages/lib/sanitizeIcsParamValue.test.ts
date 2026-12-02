import { describe, expect, it } from "vitest";

import { sanitizeIcsParamValue } from "./sanitizeIcsParamValue";

describe("sanitizeIcsParamValue", () => {
  it("leaves ordinary names untouched", () => {
    expect(sanitizeIcsParamValue("Pro Example")).toBe("Pro Example");
    expect(sanitizeIcsParamValue("Zoë O'Neill-Müller (Sales)")).toBe("Zoë O'Neill-Müller (Sales)");
    expect(sanitizeIcsParamValue("山田 太郎")).toBe("山田 太郎");
  });

  it("returns an empty string for missing values", () => {
    expect(sanitizeIcsParamValue(undefined)).toBe("");
    expect(sanitizeIcsParamValue(null)).toBe("");
    expect(sanitizeIcsParamValue(" \r\n\t ")).toBe("");
  });

  it("removes CR, LF and other control characters", () => {
    const result = sanitizeIcsParamValue("Eve\r\nATTENDEE\nX\u2028Y\u0000Z\tEnd");
    expect(result).toBe("Eve ATTENDEE X Y Z End");
  });

  it("quotes values that contain a parameter or value delimiter", () => {
    expect(sanitizeIcsParamValue("Doe, John")).toBe('"Doe, John"');
    expect(sanitizeIcsParamValue("Eve:mailto:spoof@evil.test")).toBe('"Eve:mailto:spoof@evil.test"');
    expect(sanitizeIcsParamValue("Eve;PARTSTAT=DECLINED")).toBe('"Eve;PARTSTAT=DECLINED"');
  });

  it("never lets a double quote through, so a quoted value cannot be closed early", () => {
    const result = sanitizeIcsParamValue('Eve":mailto:spoof@evil.test;X="');
    expect(result).toBe("\"Eve':mailto:spoof@evil.test;X='\"");
    expect(result.slice(1, -1)).not.toContain('"');
  });

  it("caps the length", () => {
    expect(sanitizeIcsParamValue("a".repeat(5000)).length).toBe(255);
  });
});
