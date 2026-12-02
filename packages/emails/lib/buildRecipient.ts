const MAX_DISPLAY_NAME_LENGTH = 200;

export type MailRecipient = string | { name: string; address: string };

/**
 * A display name is free text typed by a booker or a user. It must never be parsed for addresses, so everything
 * that has a meaning in an address list (and every control character) is replaced before it is used.
 */
const sanitizeRecipientName = (name: string) =>
  name
    // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is removed here
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029;,"<>():]/g, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, MAX_DISPLAY_NAME_LENGTH)
    .trim();

/**
 * Turns the `"<display name> <<address>>"` string the e-mail templates build into a nodemailer address object.
 *
 * Handing nodemailer the string makes it parse the display name as an address list: a name such as
 * `Eve <hidden@victim.test>, Bob` added a recipient that is recorded nowhere. The templates always append the
 * (validated) address last, so the address is whatever sits in the last pair of angle brackets and everything
 * in front of it is the name - which nodemailer then quotes / encodes itself and never parses.
 * Address-only values (`a@x.test` or `a@x.test,b@y.test`) are returned unchanged.
 */
export const buildRecipient = (to: string): MailRecipient => {
  if (typeof to !== "string") return to;

  const trimmed = to.trim();
  if (!trimmed.endsWith(">")) return to;

  const open = trimmed.lastIndexOf("<");
  if (open === -1) return to;

  return {
    name: sanitizeRecipientName(trimmed.slice(0, open)),
    address: trimmed.slice(open + 1, -1).trim(),
  };
};
