import type { ValidationError } from "@nestjs/common";

/** Errors reported per list (the top-level list and each list of children). */
export const MAX_VALIDATION_ERRORS_PER_LEVEL = 20;
const MAX_VALIDATION_ERROR_DEPTH = 8;

export type CompactValidationError = {
  property: string;
  constraints?: Record<string, string>;
  children?: CompactValidationError[];
};

/**
 * What a 400 response says about a body that failed validation: which property, which rule.
 *
 * class-validator's errors used to go out as they are, with `target` and `value`. For a list of N
 * invalid elements that is N child errors which each carry the whole list, so a 3 kB request produced a
 * 3.6 MB response (and log line), growing with the square of N. The response now names property and
 * rule only, never echoes the input, and reports at most MAX_VALIDATION_ERRORS_PER_LEVEL errors per
 * list; the rest is counted.
 */
export function compactValidationErrors(errors: ValidationError[], depth = 0): CompactValidationError[] {
  const compact: CompactValidationError[] = errors.slice(0, MAX_VALIDATION_ERRORS_PER_LEVEL).map((error) => {
    const entry: CompactValidationError = { property: error.property };
    if (error.constraints && Object.keys(error.constraints).length > 0) {
      entry.constraints = error.constraints;
    }
    if (error.children?.length && depth < MAX_VALIDATION_ERROR_DEPTH) {
      entry.children = compactValidationErrors(error.children, depth + 1);
    }
    return entry;
  });

  if (errors.length > MAX_VALIDATION_ERRORS_PER_LEVEL) {
    compact.push({
      property: "…",
      constraints: {
        truncated: `${errors.length - MAX_VALIDATION_ERRORS_PER_LEVEL} more validation errors not shown`,
      },
    });
  }
  return compact;
}
