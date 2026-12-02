const DEFAULT_MAX_INPUT_ARRAY_ITEMS = 50_000;

const fromEnv = Number(process.env.TRPC_MAX_INPUT_ARRAY_ITEMS);

/**
 * Upper bound for the number of array elements in the input of one procedure call, summed over all arrays
 * in it. zod reports one issue per failing element and has no cap (GHSA-mrhx-c7xc-m3w5 in zod below
 * 4.6.6), so a body of a megabyte that holds nothing but failing elements costs well over a hundred
 * megabytes and a second of blocked event loop. No procedure takes anything close to this many elements.
 */
export const MAX_INPUT_ARRAY_ITEMS: number =
  Number.isInteger(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_MAX_INPUT_ARRAY_ITEMS;

/**
 * Tells whether a value holds more than `limit` array, Set or Map elements in total. It stops as soon as
 * the limit is passed, so the check itself stays cheap for oversized input.
 */
export function exceedsArrayItemLimit(input: unknown, limit: number = MAX_INPUT_ARRAY_ITEMS): boolean {
  let items = 0;
  const seen = new WeakSet<object>();
  const pending: unknown[] = [input];

  while (pending.length > 0) {
    const value = pending.pop();
    if (typeof value !== "object" || value === null || seen.has(value)) continue;
    seen.add(value);

    if (Array.isArray(value) || value instanceof Set) {
      items += Array.isArray(value) ? value.length : value.size;
      if (items > limit) return true;
      value.forEach((element: unknown) => pending.push(element));
    } else if (value instanceof Map) {
      items += value.size;
      if (items > limit) return true;
      value.forEach((element: unknown, key: unknown) => pending.push(key, element));
    } else if (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) {
      for (const element of Object.values(value)) pending.push(element);
    }
  }

  return false;
}
