const MAX_GREETING_NAME_LENGTH = 64;

/**
 * The verification-code mail can be requested by anyone for any address and greets with a name taken from the
 * request. Returns the name only when it is what a name looks like - one short line without anything a mail
 * client turns into a link - and an empty string otherwise, so the mail greets without a name instead of
 * carrying free text of the requester to a third party.
 */
export const getSafeGreetingName = (name: string | null | undefined): string => {
  if (typeof name !== "string") return "";

  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what is checked here
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) return "";

  const cleaned = name.replace(/\s+/g, " ").trim();

  if (!cleaned || cleaned.length > MAX_GREETING_NAME_LENGTH) return "";
  // URL, path, address and markup characters
  if (/[/\\:@<>[\]]/.test(cleaned)) return "";
  // Bare host names ("evil.test", "www.evil.test") are auto-linked by mail clients as well
  if (/[^\s.]\.[^\s.\d]{2,}/.test(cleaned)) return "";

  return cleaned;
};
