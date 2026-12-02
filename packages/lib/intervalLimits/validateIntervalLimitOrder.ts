import { ascendingLimitKeys } from "./intervalLimit";
import type { IntervalLimit } from "./intervalLimitSchema";

export const validateIntervalLimitOrder = (input: IntervalLimit): boolean => {
  // Read the limits in the canonical ascending period order (day < week < month < year) and require
  // each present limit to be >= the previous one. Sorting the input entries by value instead made the
  // result depend on key iteration order whenever two limits were equal (Postgres jsonb returns keys
  // shorter-first), so a valid config like { PER_WEEK: 60, PER_DAY: 60 } was wrongly rejected.
  const limits = ascendingLimitKeys.map((key) => input[key]).filter((limit) => limit !== undefined);

  return limits.every((limit, index) => index === 0 || limits[index - 1] <= limit);
};
