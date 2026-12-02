import { describe, expect, it } from "vitest";

import { buildTimezoneOptions, parseTimezone } from "./timezoneOptions";

const ZONES = {
  "America/Sao_Paulo": "Sao Paulo",
  "America/Argentina/Buenos_Aires": "Buenos Aires",
  "America/New_York": "New York",
  "America/Detroit": "Detroit",
  "Europe/Berlin": "Berlin",
  "Europe/Amsterdam": "Amsterdam",
  "Asia/Kolkata": "Kolkata",
};

describe("buildTimezoneOptions", () => {
  it("keeps one option per zone, also for zones that share an offset", () => {
    const options = buildTimezoneOptions(ZONES);

    expect(options.map((option) => option.value).sort()).toEqual(Object.keys(ZONES).sort());
  });

  it("sorts by offset and labels with the offset and the given text", () => {
    const options = buildTimezoneOptions(ZONES);

    const offsets = options.map((option) => option.offset ?? 0);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(options.find((option) => option.value === "Asia/Kolkata")?.label).toBe("(GMT+5:30) Kolkata");
    expect(options.find((option) => option.value === "America/Sao_Paulo")?.label).toMatch(/^\(GMT-\d:00\) Sao Paulo$/);
  });

  it("leaves out a zone the timezone data does not know instead of throwing", () => {
    const options = buildTimezoneOptions({ "Europe/Berlin": "Berlin", "Nowhere/Atlantis": "Atlantis" });

    expect(options.map((option) => option.value)).toEqual(["Europe/Berlin"]);
  });

  it("knows Europe/Kyiv", () => {
    expect(buildTimezoneOptions({ "Europe/Kyiv": "Kyiv" })).toHaveLength(1);
  });
});

describe("parseTimezone", () => {
  const options = buildTimezoneOptions(ZONES);

  it("selects exactly the zone that was given, not another one with the same offset", () => {
    expect(parseTimezone("America/New_York", options)?.value).toBe("America/New_York");
    expect(parseTimezone("America/Detroit", options)?.value).toBe("America/Detroit");
    expect(parseTimezone("Europe/Amsterdam", options)?.value).toBe("Europe/Amsterdam");
    expect(parseTimezone({ value: "Europe/Berlin", label: "" }, options)?.value).toBe("Europe/Berlin");
  });

  it("returns an option object unchanged", () => {
    const option = { value: "Europe/Berlin", label: "Berlin" };

    expect(parseTimezone(option, options)).toBe(option);
  });

  it("shows a zone that is not in the list as a listed zone with the same offset", () => {
    const shown = parseTimezone("Europe/Vienna", options);

    expect(["Europe/Berlin", "Europe/Amsterdam"]).toContain(shown?.value);
  });

  it("returns nothing for an empty or unknown value", () => {
    expect(parseTimezone(undefined, options)).toBeUndefined();
    expect(parseTimezone("", options)).toBeUndefined();
    expect(parseTimezone("Nowhere/Atlantis", options)).toBeUndefined();
    expect(parseTimezone("not-a-zone", options)).toBeUndefined();
  });
});
