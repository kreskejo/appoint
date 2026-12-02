import "reflect-metadata";

import { validate } from "class-validator";
import { describe, expect, it } from "vitest";

import { BooleanFieldInput_2024_06_14 } from "./booking-fields.input";
import { containsHtmlTag, MAX_LABEL_LENGTH } from "./no-html-tags.validator";

describe("booking field labels", () => {
  it("recognises HTML markup and leaves markdown and comparisons alone", () => {
    expect(containsHtmlTag('<style onload="x"></style>')).toBe(true);
    expect(containsHtmlTag("I agree<img src=x>")).toBe(true);
    expect(containsHtmlTag("</p>")).toBe(true);
    expect(containsHtmlTag("<!-- x -->")).toBe(true);
    expect(containsHtmlTag("I accept the [terms](https://example.com) **now**")).toBe(false);
    expect(containsHtmlTag("age > 18 and < 99, a<3")).toBe(false);
  });

  const field = (label: string) =>
    Object.assign(new BooleanFieldInput_2024_06_14(), {
      type: "boolean",
      slug: "agree",
      label,
      required: false,
    });

  it("refuses a checkbox label with markup (R2B-07) or of absurd length", async () => {
    const withMarkup = await validate(field(`<style onload="window.__xss=1"></style>`));
    expect(withMarkup.find((error) => error.property === "label")?.constraints).toHaveProperty("noHtmlTags");

    const tooLong = await validate(field("a".repeat(MAX_LABEL_LENGTH + 1)));
    expect(tooLong.find((error) => error.property === "label")?.constraints).toHaveProperty("noHtmlTags");
  });

  it("accepts an ordinary label", async () => {
    const errors = await validate(field("I accept the [terms](https://example.com/terms)"));
    expect(errors.find((error) => error.property === "label")).toBeUndefined();
  });
});
