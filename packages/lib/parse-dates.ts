import { RRule } from "rrule";

import type { Dayjs } from "@calcom/dayjs";
import dayjs from "@calcom/dayjs";
import { detectBrowserTimeFormat, TimeFormat } from "@calcom/lib/timeFormat";
import type { RecurringEvent } from "@calcom/types/Calendar";

import { parseZone } from "./parse-zone";

type ExtraOptions = { withDefaultTimeFormat?: boolean; selectedTimeFormat?: TimeFormat };

const processDate = (
  date: string | null | Dayjs,
  language: string,
  timeZone: string,
  options?: ExtraOptions
) => {
  const parsedZone = parseZone(date);
  if (!parsedZone?.isValid()) return "Invalid date";
  const formattedTime = parsedZone?.format(
    options?.withDefaultTimeFormat
      ? TimeFormat.TWELVE_HOUR
      : options?.selectedTimeFormat || detectBrowserTimeFormat
  );
  return `${formattedTime}, ${dayjs(date)
    .toDate()
    .toLocaleString(language, { dateStyle: "full", timeZone })}`;
};

export const parseDateTimeWithTimeZone = (
  date: Date,
  language: string,
  timezone: string,
  options?: ExtraOptions
): string => {
  // Build the formatting options fresh for every call. Sharing a single
  // module-level options object across calls leaks timezone and time-format
  // state: a 24h-format call deletes `hour12`/sets `hourCycle: "h24"` on the
  // shared object, so a later default call silently formats in 24h, and under
  // concurrent server rendering two calls race on the shared `timeZone`.
  const timeOptions: Intl.DateTimeFormatOptions = {
    hour12: true,
    hourCycle: "h12",
    hour: "numeric",
    minute: "numeric",
    timeZone: timezone,
  };

  const dateOptions: Intl.DateTimeFormatOptions = {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: timezone,
  };

  if (options?.withDefaultTimeFormat) {
    timeOptions.hourCycle = "h12";
  } else if (options?.selectedTimeFormat) {
    timeOptions.hourCycle = options.selectedTimeFormat === TimeFormat.TWELVE_HOUR ? "h12" : "h24";
    if (timeOptions.hourCycle === "h24") {
      delete timeOptions.hour12;
    }
  }
  const formattedDate = new Date(date).toLocaleDateString(language, dateOptions);
  const formattedTime = new Date(date)
    .toLocaleTimeString(language, timeOptions)
    .replace(" ", "")
    .toLowerCase();
  return `${formattedTime}, ${formattedDate}`;
};

export const parseRecurringDates = (
  {
    startDate,
    timeZone,
    recurringEvent,
    recurringCount,
    selectedTimeFormat,
    withDefaultTimeFormat,
  }: {
    startDate: string | null | Dayjs;
    timeZone: string;
    recurringEvent: RecurringEvent | null;
    recurringCount: number;
    selectedTimeFormat?: TimeFormat;
    withDefaultTimeFormat?: boolean;
  },
  language: string
): [string[], Date[]] => {
  const zone = recurringEvent?.tzid || timeZone;
  const start = dayjs(startDate).tz(zone);
  const wallTimeFormat = "YYYY-MM-DDTHH:mm:ss.SSS";
  // RRule iterates calendar fields. Represent them in UTC until each occurrence
  // is converted to an instant in the recurrence's time zone.
  const rule = new RRule({
    ...recurringEvent,
    tzid: undefined,
    count: recurringCount,
    dtstart: start.utc(true).toDate(),
    until: recurringEvent?.until && dayjs(recurringEvent.until).tz(zone).utc(true).toDate(),
  });
  const times = rule
    .all()
    .map((date, index) => (index === 0 ? start : dayjs.tz(dayjs.utc(date).format(wallTimeFormat), zone)));
  const dateStrings = times.map((t) => {
    // finally; show in local timeZone again
    return processDate(t.tz(timeZone), language, timeZone, { selectedTimeFormat, withDefaultTimeFormat });
  });

  return [dateStrings, times.map((t) => t.toDate())];
};
