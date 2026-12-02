import type { ValidationOptions } from "class-validator";
import { registerDecorator } from "class-validator";

/** `<` followed by a letter, `/` or `!` starts an HTML tag, comment or declaration. "a < b" does not. */
const HTML_TAG_START = /<[a-zA-Z/!?]/;

export const MAX_LABEL_LENGTH = 2000;

export function containsHtmlTag(value: string): boolean {
  return HTML_TAG_START.test(value);
}

/**
 * For texts that are shown to bookers, some of them as HTML (checkbox labels are rendered as markdown).
 * Markdown stays possible; HTML markup is refused when the text is stored, so that no later reader has
 * to get the sanitising right. The length is bounded generously above any real label.
 */
export function NoHtmlTags(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: "noHtmlTags",
      target: object.constructor,
      propertyName,
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (value === undefined || value === null) return true;
          return typeof value === "string" && value.length <= MAX_LABEL_LENGTH && !containsHtmlTag(value);
        },
        defaultMessage() {
          return `${propertyName} must not contain HTML tags and must not be longer than ${MAX_LABEL_LENGTH} characters`;
        },
      },
    });
  };
}
