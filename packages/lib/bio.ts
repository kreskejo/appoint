/**
 * A profile bio is markdown that is converted on every view of the public profile page. The converters
 * get slower faster than the text grows, so the text is bounded when it is saved and again before it
 * is rendered (rows saved before the limit existed, or written through another interface).
 */
export const BIO_MAX_LENGTH = 3000;

export function truncateBio(bio: string | null | undefined): string {
  if (!bio) return "";
  return bio.length > BIO_MAX_LENGTH ? bio.slice(0, BIO_MAX_LENGTH) : bio;
}
