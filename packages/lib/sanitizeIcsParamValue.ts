const MAX_ICS_PARAM_VALUE_LENGTH = 255;

/**
 * Makes a free-text value (a person's name) safe to be written as an iCalendar parameter value such as `CN=`.
 *
 * `ics` 2.x writes the name of an attendee / organizer verbatim behind `CN=`. RFC 5545 section 3.2 only allows
 * `paramtext` (no control characters, `"`, `;`, `:`, `,`) or a quoted string (no control characters, no `"`)
 * there, so a raw name could end the parameter, replace the `mailto:` value or - with CR/LF - add whole
 * properties and components to the invite.
 */
export const sanitizeIcsParamValue = (value: string | null | undefined): string => {
  if (!value) return "";

  const cleaned = String(value)
    // Control characters (CR, LF, TAB, ...) and the Unicode line/paragraph separators can never be part of a value
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed here
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ")
    // A double quote cannot be escaped inside a parameter value
    .replace(/"/g, "'")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, MAX_ICS_PARAM_VALUE_LENGTH)
    .trim();

  if (!cleaned) return "";

  // `;`, `:` and `,` are only allowed inside a quoted string
  return /[;:,]/.test(cleaned) ? `"${cleaned}"` : cleaned;
};
