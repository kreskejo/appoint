/**
 * Express 5 types a route parameter as `string | string[]`: a wildcard segment arrives as a list. The
 * guards work with named parameters. A list is answered like a missing value, with an empty string, which
 * every guard already refuses or fails to find.
 */
export function routeParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}
