import spacetime from "spacetime";
import soft from "timezone-soft";

/**
 * The option list of the timezone select. This is the behaviour of react-timezone-select 1.x, kept here
 * because its later versions merge all zones that share an offset into one entry and move a chosen zone
 * to another city with the same offset. For scheduling every zone has to stay what the user picked.
 */
export type ILabelStyle = "original" | "altName" | "abbrev";

export interface ITimezoneOption {
  value: string;
  label: string;
  abbrev?: string;
  altName?: string;
  offset?: number;
}

export type ITimezone = ITimezoneOption | string;

/** IANA zone name -> the text shown for it, for example `{ "Europe/Berlin": "Berlin" }`. */
export type ICustomTimezone = Record<string, string>;

/** One option per zone, sorted by offset. A zone the timezone data does not know is left out. */
export function buildTimezoneOptions(
  timezones: ICustomTimezone,
  labelStyle: ILabelStyle = "original"
): ITimezoneOption[] {
  const options: ITimezoneOption[] = [];

  for (const [zone, text] of Object.entries(timezones)) {
    let now: ReturnType<typeof spacetime.now>;
    try {
      now = spacetime.now(zone);
    } catch {
      continue;
    }
    const tz = now.timezone();
    const names = soft(zone)[0];
    const abbrev = now.isDST() ? names?.daylight?.abbr : names?.standard?.abbr;
    const altName = now.isDST() ? names?.daylight?.name : names?.standard?.name;

    const minutes = tz.current.offset * 60;
    const hours = `${(minutes / 60) ^ 0}:${minutes % 60 === 0 ? "00" : Math.abs(minutes % 60)}`;
    const prefix = `(GMT${hours.includes("-") ? hours : `+${hours}`}) ${text}`;

    let label = prefix;
    if (labelStyle === "altName") {
      label = `${prefix} ${altName?.length ? `(${altName})` : ""}`;
    } else if (labelStyle === "abbrev") {
      label = `${prefix} ${abbrev && abbrev.length < 5 ? `(${abbrev})` : ""}`;
    }

    options.push({ value: tz.name, label, offset: tz.current.offset, abbrev, altName });
  }

  return options.sort((a, b) => (a.offset ?? 0) - (b.offset ?? 0));
}

/**
 * A zone that is not in the list is shown as the listed zone that fits it best: same offset and same
 * daylight saving behaviour, preferring a matching city or region name.
 */
const findClosestOption = (zone: string, options: ITimezoneOption[]): ITimezoneOption | undefined => {
  let now: ReturnType<typeof spacetime.now>;
  try {
    now = spacetime.now(zone);
  } catch {
    return undefined;
  }
  const city = now.tz.substring(now.tz.indexOf("/") + 1);
  const region = now.tz.substring(0, now.tz.indexOf("/"));
  const hasDst = now.timezone().hasDst;

  return options
    .filter((option) => option.offset === now.timezone().current.offset)
    .map((option) => {
      const known = now.timezones[option.value.toLowerCase()];
      let score = 0;
      if (known && !!known.dst === hasDst) {
        if (option.value.toLowerCase().indexOf(city) !== -1) score += 8;
        if (option.label.toLowerCase().indexOf(city) !== -1) score += 4;
        if (option.value.toLowerCase().indexOf(region)) score += 2;
        score += 1;
      } else if (option.value === "GMT") {
        score += 1;
      }
      return { option, score };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ option }) => option)[0];
};

/** The option to show as selected for a value given as zone name or as option. */
export function parseTimezone(
  value: ITimezone | null | undefined,
  options: ITimezoneOption[]
): ITimezoneOption | undefined {
  if (!value) return undefined;
  if (typeof value === "object") {
    if (value.value && value.label) return value;
    return value.value ? options.find((option) => option.value === value.value) : undefined;
  }
  const exact = options.find((option) => option.value === value);
  if (exact) return exact;
  return value.indexOf("/") !== -1 ? findClosestOption(value, options) : undefined;
}
